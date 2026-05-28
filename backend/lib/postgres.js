const { Pool } = require('pg');
const { AsyncLocalStorage } = require('node:async_hooks');
const fs = require('node:fs');

let pool;
const rlsContext = new AsyncLocalStorage();
const DEFAULT_DATABASE_API_ROLE = 'yenedesk_api';
const RLS_PROBE_OWNER_A = '00000000-0000-4000-8000-0000000000a1';
const RLS_PROBE_OWNER_B = '00000000-0000-4000-8000-0000000000b2';
const TENANT_TABLES = [
  'profiles',
  'deleted_accounts',
  'user_settings',
  'user_secrets',
  'notes',
  'note_tags',
  'note_revisions',
  'notes_vec_meta',
  'tasks',
  'ai_calls',
  'ai_conversations',
  'ai_messages',
  'message_ingestions',
  'finance_categories',
  'finance_import_batches',
  'finance_transactions',
  'finance_budgets',
  'finance_recurring',
  'fitness_workouts',
  'meal_recipes',
  'meal_plans',
  'telegram_bindings',
  'telegram_bind_codes',
];

function connectionStringParam(connectionString, name) {
  try {
    return new URL(connectionString).searchParams.get(name) || '';
  } catch {
    return '';
  }
}

function runtimeConnectionString(connectionString) {
  try {
    const url = new URL(connectionString);
    for (const param of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert']) {
      url.searchParams.delete(param);
    }
    return url.toString();
  } catch {
    return connectionString;
  }
}

function sslConfig(connectionString) {
  const sslMode = String(
    process.env.PGSSLMODE ||
      connectionStringParam(connectionString, 'sslmode') ||
      '',
  ).trim().toLowerCase();
  if (sslMode === 'disable') return false;

  const sslRootCertPath = String(
    process.env.PGSSLROOTCERT ||
      process.env.DATABASE_SSL_CA_FILE ||
      connectionStringParam(connectionString, 'sslrootcert') ||
      '',
  ).trim();
  const sslRootCert = sslRootCertPath ? fs.readFileSync(sslRootCertPath, 'utf8') : undefined;

  if (/sslmode=(require|verify-ca|verify-full)/i.test(connectionString)) {
    return { rejectUnauthorized: true, ...(sslRootCert ? { ca: sslRootCert } : {}) };
  }
  if (/\.supabase\.(co|com)/i.test(connectionString)) {
    return { rejectUnauthorized: true, ...(sslRootCert ? { ca: sslRootCert } : {}) };
  }
  return undefined;
}

function getPool() {
  if (pool) return pool;

  const connectionString = String(process.env.DATABASE_URL || '').trim();
  if (!connectionString) {
    throw new Error('DATABASE_URL is required for the Postgres data backend.');
  }

  pool = new Pool({
    connectionString: runtimeConnectionString(connectionString),
    max: Number(process.env.PG_POOL_MAX || 10),
    idleTimeoutMillis: Number(process.env.PG_IDLE_TIMEOUT_MS || 30_000),
    connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT_MS || 10_000),
    ssl: sslConfig(connectionString),
  });

  return pool;
}

function rlsOwnerId() {
  const store = rlsContext.getStore();
  return store?.ownerId || null;
}

async function setRlsContext(client, ownerId) {
  if (!ownerId) return;
  await client.query(
    `select
       set_config('request.jwt.claim.sub', $1, true),
       set_config('request.jwt.claim.role', 'authenticated', true)`,
    [String(ownerId)],
  );
}

function runWithRlsContext(ownerId, fn) {
  if (!ownerId) return fn();
  return rlsContext.run({ ownerId: String(ownerId) }, fn);
}

async function query(text, params = []) {
  const ownerId = rlsOwnerId();
  if (!ownerId) return getPool().query(text, params);

  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await setRlsContext(client, ownerId);
    const result = await client.query(text, params);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function one(text, params = []) {
  const result = await query(text, params);
  return result.rows[0] || null;
}

async function many(text, params = []) {
  const result = await query(text, params);
  return result.rows;
}

async function withTransaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await setRlsContext(client, rlsOwnerId());
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function ping() {
  await query('select 1 as ok');
}

function expectedDatabaseApiRole(env = process.env) {
  return String(env.DATABASE_API_ROLE || DEFAULT_DATABASE_API_ROLE).trim() || DEFAULT_DATABASE_API_ROLE;
}

async function getDatabaseRoleSafetyStatus(client = getPool()) {
  const identity = await client.query(
    `select
       current_user::text as current_user,
       session_user::text as session_user`,
  );
  const currentUser = identity.rows[0]?.current_user || '';
  const sessionUser = identity.rows[0]?.session_user || '';
  const roleResult = await client.query(
    `select rolname, rolsuper, rolbypassrls, rolcanlogin
       from pg_roles
      where rolname = $1`,
    [currentUser],
  );
  const ownedTables = await client.query(
    `select c.relname
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       join pg_roles r on r.oid = c.relowner
      where n.nspname = 'public'
        and c.relkind in ('r', 'p')
        and r.rolname = $1
        and c.relname = any($2::text[])
      order by c.relname`,
    [currentUser, TENANT_TABLES],
  );
  const userSecretsPolicies = await client.query(
    `select policyname, coalesce(qual, '') as qual, coalesce(with_check, '') as with_check
       from pg_policies
      where schemaname = 'public'
        and tablename = 'user_secrets'
      order by policyname`,
  );
  const userSecretsDefinerFunctions = await client.query(
    `select n.nspname as schema_name, p.proname as function_name
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where p.prosecdef
        and n.nspname not in ('pg_catalog', 'information_schema')
        and (
          p.prosrc ilike '%user_secrets%'
          or pg_get_functiondef(p.oid) ilike '%user_secrets%'
          or p.prosrc ilike '%ciphertext%'
          or pg_get_functiondef(p.oid) ilike '%ciphertext%'
        )
      order by n.nspname, p.proname`,
  );

  return {
    currentUser,
    sessionUser,
    role: roleResult.rows[0] || null,
    ownedTenantTables: ownedTables.rows.map((row) => row.relname),
    userSecretsPolicies: userSecretsPolicies.rows,
    userSecretsDefinerFunctions: userSecretsDefinerFunctions.rows,
  };
}

async function assertDatabaseRoleSafety({ env = process.env, client } = {}) {
  const expectedRole = expectedDatabaseApiRole(env);
  const status = await getDatabaseRoleSafetyStatus(client || getPool());
  const role = status.role;

  if (status.currentUser !== expectedRole) {
    throw new Error(`DATABASE_URL must authenticate as ${expectedRole}; current_user is ${status.currentUser || 'unknown'}.`);
  }
  if (!role) {
    throw new Error(`Database role ${expectedRole} does not exist.`);
  }
  if (role.rolsuper) {
    throw new Error(`Database role ${expectedRole} must not be a superuser.`);
  }
  if (role.rolbypassrls) {
    throw new Error(`Database role ${expectedRole} must not have BYPASSRLS.`);
  }
  if (!role.rolcanlogin) {
    throw new Error(`Database role ${expectedRole} must be a LOGIN role for production DATABASE_URL use.`);
  }
  if (status.ownedTenantTables.length) {
    throw new Error(`Database role ${expectedRole} must not own tenant tables: ${status.ownedTenantTables.join(', ')}.`);
  }
  const expectedPolicyPattern = new RegExp(`current_user\\s*=\\s*'?${expectedRole}'?`, 'i');
  const isBackendPolicy = (policy) => {
    const expression = `${policy.qual} ${policy.with_check}`;
    return expectedPolicyPattern.test(expression)
      && /owner_id[\s\S]*auth\.uid\(\)/i.test(expression);
  };
  const isDenyPolicy = (policy) => /^(false|\(false\))$/i.test(String(policy.qual || '').trim())
    && /^(false|\(false\))?$/i.test(String(policy.with_check || '').trim());
  const hasBackendPolicy = status.userSecretsPolicies.some(isBackendPolicy);
  if (!hasBackendPolicy) {
    throw new Error(`user_secrets must be accessible only through the ${expectedRole} backend RLS policy.`);
  }
  const unsafePolicies = status.userSecretsPolicies.filter((policy) => !isBackendPolicy(policy) && !isDenyPolicy(policy));
  if (unsafePolicies.length) {
    throw new Error(`user_secrets has unexpected RLS policies for ${expectedRole}: ${unsafePolicies.map((policy) => policy.policyname).join(', ')}.`);
  }
  if (status.userSecretsDefinerFunctions.length) {
    const names = status.userSecretsDefinerFunctions
      .map((fn) => `${fn.schema_name}.${fn.function_name}`)
      .join(', ');
    throw new Error(`SECURITY DEFINER functions must not read user_secrets or ciphertext outside RLS: ${names}.`);
  }

  return status;
}

async function runRlsReadinessProbe() {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await setRlsContext(client, RLS_PROBE_OWNER_A);
    const ownerA = await client.query(
      'select marker from public.rls_readiness_probes order by marker',
    );
    await setRlsContext(client, RLS_PROBE_OWNER_B);
    const ownerB = await client.query(
      'select marker from public.rls_readiness_probes order by marker',
    );
    await client.query('ROLLBACK');

    const markersA = ownerA.rows.map((row) => row.marker);
    const markersB = ownerB.rows.map((row) => row.marker);
    if (markersA.length !== 1 || markersA[0] !== 'owner-a' || markersB.length !== 1 || markersB[0] !== 'owner-b') {
      throw new Error('RLS readiness probe did not isolate two owners.');
    }
    return { ownerA: markersA, ownerB: markersB };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function latestAppliedMigration() {
  const result = await query(
    `select version
       from yenedesk_migrations.schema_migrations
      order by version desc
      limit 1`,
  );
  return result.rows[0]?.version || null;
}

async function closePool() {
  if (!pool) return;
  const activePool = pool;
  pool = null;
  await activePool.end();
}

module.exports = {
  assertDatabaseRoleSafety,
  closePool,
  DEFAULT_DATABASE_API_ROLE,
  expectedDatabaseApiRole,
  getDatabaseRoleSafetyStatus,
  getPool,
  latestAppliedMigration,
  many,
  one,
  ping,
  query,
  RLS_PROBE_OWNER_A,
  RLS_PROBE_OWNER_B,
  runRlsReadinessProbe,
  runWithRlsContext,
  withTransaction,
};
