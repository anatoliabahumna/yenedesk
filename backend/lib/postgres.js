const { Pool } = require('pg');
const { AsyncLocalStorage } = require('node:async_hooks');
const fs = require('node:fs');

let pool;
const rlsContext = new AsyncLocalStorage();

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

async function closePool() {
  if (!pool) return;
  const activePool = pool;
  pool = null;
  await activePool.end();
}

module.exports = {
  closePool,
  getPool,
  many,
  one,
  ping,
  query,
  runWithRlsContext,
  withTransaction,
};
