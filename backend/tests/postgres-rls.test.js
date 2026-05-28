const test = require('node:test');
const assert = require('node:assert/strict');

function loadPostgresWithFakePool({ queryHandler } = {}) {
  const pgPath = require.resolve('pg');
  const postgresPath = require.resolve('../lib/postgres');
  const originalPg = require.cache[pgPath];
  const originalPostgres = require.cache[postgresPath];
  const originalDatabaseUrl = process.env.DATABASE_URL;

  class FakeClient {
    constructor() {
      this.calls = [];
      this.released = false;
    }

    async query(text, params = []) {
      this.calls.push({ text, params });
      if (queryHandler) return queryHandler({ text, params, client: this, direct: false });
      return { rows: [{ ok: true }], rowCount: 1 };
    }

    release() {
      this.released = true;
    }
  }

  class FakePool {
    constructor() {
      this.directCalls = [];
      this.clients = [];
    }

    async query(text, params = []) {
      this.directCalls.push({ text, params });
      if (queryHandler) return queryHandler({ text, params, pool: this, direct: true });
      return { rows: [{ direct: true }], rowCount: 1 };
    }

    async connect() {
      const client = new FakeClient();
      this.clients.push(client);
      return client;
    }

    async end() {}
  }

  FakePool.instances = [];
  const Pool = class extends FakePool {
    constructor(options) {
      super();
      this.options = options;
      FakePool.instances.push(this);
    }
  };

  process.env.DATABASE_URL = 'postgresql://example.invalid/postgres';
  delete require.cache[postgresPath];
  require.cache[pgPath] = { id: pgPath, filename: pgPath, loaded: true, exports: { Pool } };

  const postgres = require('../lib/postgres');

  return {
    FakePool,
    postgres,
    async cleanup() {
      await postgres.closePool();
      if (originalPostgres) require.cache[postgresPath] = originalPostgres;
      else delete require.cache[postgresPath];
      if (originalPg) require.cache[pgPath] = originalPg;
      else delete require.cache[pgPath];
      if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = originalDatabaseUrl;
    },
  };
}

test('query uses direct pool query when no RLS owner context is active', async () => {
  const { FakePool, postgres, cleanup } = loadPostgresWithFakePool();
  try {
    const result = await postgres.query('select 1', []);
    assert.deepEqual(result.rows, [{ direct: true }]);
    assert.equal(FakePool.instances.length, 1);
    assert.deepEqual(FakePool.instances[0].directCalls.map((call) => call.text), ['select 1']);
    assert.equal(FakePool.instances[0].clients.length, 0);
  } finally {
    await cleanup();
  }
});

test('assertDatabaseRoleSafety accepts the documented yenedesk_api login role', async () => {
  const { postgres, cleanup } = loadPostgresWithFakePool({
    queryHandler({ text }) {
      if (text.includes('current_user::text')) {
        return { rows: [{ current_user: 'yenedesk_api', session_user: 'yenedesk_api' }], rowCount: 1 };
      }
      if (text.includes('from pg_roles')) {
        return { rows: [{ rolname: 'yenedesk_api', rolsuper: false, rolbypassrls: false, rolcanlogin: true }], rowCount: 1 };
      }
      if (text.includes('from pg_class')) {
        return { rows: [], rowCount: 0 };
      }
      if (text.includes('from pg_policies')) {
        return {
          rows: [{
            policyname: 'user_secrets backend owned rows',
            qual: "current_user = 'yenedesk_api' and owner_id = auth.uid()",
            with_check: "current_user = 'yenedesk_api' and owner_id = auth.uid()",
          }],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    },
  });
  try {
    const status = await postgres.assertDatabaseRoleSafety();
    assert.equal(status.currentUser, 'yenedesk_api');
  } finally {
    await cleanup();
  }
});

test('assertDatabaseRoleSafety rejects unsafe production database roles', async (t) => {
  const cases = [
    {
      name: 'wrong role',
      identity: { current_user: 'postgres', session_user: 'postgres' },
      role: { rolname: 'postgres', rolsuper: true, rolbypassrls: true, rolcanlogin: true },
      message: /must authenticate as yenedesk_api/,
    },
    {
      name: 'superuser',
      role: { rolname: 'yenedesk_api', rolsuper: true, rolbypassrls: false, rolcanlogin: true },
      message: /must not be a superuser/,
    },
    {
      name: 'BYPASSRLS',
      role: { rolname: 'yenedesk_api', rolsuper: false, rolbypassrls: true, rolcanlogin: true },
      message: /must not have BYPASSRLS/,
    },
    {
      name: 'NOLOGIN',
      role: { rolname: 'yenedesk_api', rolsuper: false, rolbypassrls: false, rolcanlogin: false },
      message: /must be a LOGIN role/,
    },
    {
      name: 'table owner bypass',
      role: { rolname: 'yenedesk_api', rolsuper: false, rolbypassrls: false, rolcanlogin: true },
      ownedTables: [{ relname: 'notes' }],
      message: /must not own tenant tables: notes/,
    },
  ];

  for (const scenario of cases) {
    await t.test(scenario.name, async () => {
      const { postgres, cleanup } = loadPostgresWithFakePool({
        queryHandler({ text }) {
          if (text.includes('current_user::text')) {
            return {
              rows: [scenario.identity || { current_user: 'yenedesk_api', session_user: 'yenedesk_api' }],
              rowCount: 1,
            };
          }
          if (text.includes('from pg_roles')) {
            return { rows: [scenario.role], rowCount: 1 };
          }
          if (text.includes('from pg_class')) {
            return { rows: scenario.ownedTables || [], rowCount: scenario.ownedTables?.length || 0 };
          }
          if (text.includes('from pg_policies')) {
            return {
              rows: [{
                policyname: 'user_secrets backend owned rows',
                qual: "current_user = 'yenedesk_api' and owner_id = auth.uid()",
                with_check: "current_user = 'yenedesk_api' and owner_id = auth.uid()",
              }],
              rowCount: 1,
            };
          }
          return { rows: [], rowCount: 0 };
        },
      });
      try {
        await assert.rejects(() => postgres.assertDatabaseRoleSafety(), scenario.message);
      } finally {
        await cleanup();
      }
    });
  }
});

test('runRlsReadinessProbe verifies two-owner isolation through RLS', async () => {
  const { postgres, cleanup } = loadPostgresWithFakePool({
    queryHandler({ text, params, client }) {
      if (text === 'BEGIN' || text === 'ROLLBACK') return { rows: [], rowCount: 0 };
      if (text.includes("set_config('request.jwt.claim.sub'")) {
        client.ownerId = params[0];
        return { rows: [], rowCount: 1 };
      }
      if (text.includes('from public.rls_readiness_probes')) {
        if (client.ownerId === postgres.RLS_PROBE_OWNER_A) {
          return { rows: [{ marker: 'owner-a' }], rowCount: 1 };
        }
        if (client.ownerId === postgres.RLS_PROBE_OWNER_B) {
          return { rows: [{ marker: 'owner-b' }], rowCount: 1 };
        }
      }
      return { rows: [], rowCount: 0 };
    },
  });
  try {
    const result = await postgres.runRlsReadinessProbe();
    assert.deepEqual(result, { ownerA: ['owner-a'], ownerB: ['owner-b'] });
  } finally {
    await cleanup();
  }
});

test('assertDatabaseRoleSafety rejects missing user_secrets backend policy', async () => {
  const { postgres, cleanup } = loadPostgresWithFakePool({
    queryHandler({ text }) {
      if (text.includes('current_user::text')) {
        return { rows: [{ current_user: 'yenedesk_api', session_user: 'yenedesk_api' }], rowCount: 1 };
      }
      if (text.includes('from pg_roles')) {
        return { rows: [{ rolname: 'yenedesk_api', rolsuper: false, rolbypassrls: false, rolcanlogin: true }], rowCount: 1 };
      }
      if (text.includes('from pg_class')) {
        return { rows: [], rowCount: 0 };
      }
      if (text.includes('from pg_policies')) {
        return { rows: [], rowCount: 0 };
      }
      return { rows: [], rowCount: 0 };
    },
  });
  try {
    await assert.rejects(
      () => postgres.assertDatabaseRoleSafety(),
      /user_secrets must be accessible only through the yenedesk_api backend RLS policy/,
    );
  } finally {
    await cleanup();
  }
});

test('assertDatabaseRoleSafety rejects extra permissive user_secrets policies', async () => {
  const { postgres, cleanup } = loadPostgresWithFakePool({
    queryHandler({ text }) {
      if (text.includes('current_user::text')) {
        return { rows: [{ current_user: 'yenedesk_api', session_user: 'yenedesk_api' }], rowCount: 1 };
      }
      if (text.includes('from pg_roles')) {
        return { rows: [{ rolname: 'yenedesk_api', rolsuper: false, rolbypassrls: false, rolcanlogin: true }], rowCount: 1 };
      }
      if (text.includes('from pg_class')) {
        return { rows: [], rowCount: 0 };
      }
      if (text.includes('from pg_policies')) {
        return {
          rows: [
            {
              policyname: 'user_secrets backend owned rows',
              qual: "current_user = 'yenedesk_api' and owner_id = auth.uid()",
              with_check: "current_user = 'yenedesk_api' and owner_id = auth.uid()",
            },
            {
              policyname: 'user_secrets accidental client rows',
              qual: 'owner_id = auth.uid()',
              with_check: 'owner_id = auth.uid()',
            },
          ],
          rowCount: 2,
        };
      }
      return { rows: [], rowCount: 0 };
    },
  });
  try {
    await assert.rejects(
      () => postgres.assertDatabaseRoleSafety(),
      /unexpected RLS policies.*user_secrets accidental client rows/,
    );
  } finally {
    await cleanup();
  }
});

test('assertDatabaseRoleSafety rejects security definer user_secrets readers', async () => {
  const { postgres, cleanup } = loadPostgresWithFakePool({
    queryHandler({ text }) {
      if (text.includes('current_user::text')) {
        return { rows: [{ current_user: 'yenedesk_api', session_user: 'yenedesk_api' }], rowCount: 1 };
      }
      if (text.includes('from pg_roles')) {
        return { rows: [{ rolname: 'yenedesk_api', rolsuper: false, rolbypassrls: false, rolcanlogin: true }], rowCount: 1 };
      }
      if (text.includes('from pg_class')) {
        return { rows: [], rowCount: 0 };
      }
      if (text.includes('from pg_policies')) {
        return {
          rows: [{
            policyname: 'user_secrets backend owned rows',
            qual: "current_user = 'yenedesk_api' and owner_id = auth.uid()",
            with_check: "current_user = 'yenedesk_api' and owner_id = auth.uid()",
          }],
          rowCount: 1,
        };
      }
      if (text.includes('from pg_proc')) {
        return {
          rows: [{ schema_name: 'private', function_name: 'get_telegram_secret_by_chat_id' }],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    },
  });
  try {
    await assert.rejects(
      () => postgres.assertDatabaseRoleSafety(),
      /SECURITY DEFINER functions must not read user_secrets.*private\.get_telegram_secret_by_chat_id/,
    );
  } finally {
    await cleanup();
  }
});

test('query sets Supabase RLS claims for the active owner', async () => {
  const { FakePool, postgres, cleanup } = loadPostgresWithFakePool();
  try {
    await postgres.runWithRlsContext('00000000-0000-4000-8000-000000000001', () => postgres.query('select * from public.notes where owner_id = $1', ['owner']));

    const client = FakePool.instances[0].clients[0];
    assert.equal(client.released, true);
    assert.deepEqual(client.calls.map((call) => call.text), [
      'BEGIN',
      `select
       set_config('request.jwt.claim.sub', $1, true),
       set_config('request.jwt.claim.role', 'authenticated', true)`,
      'select * from public.notes where owner_id = $1',
      'COMMIT',
    ]);
    assert.deepEqual(client.calls[1].params, ['00000000-0000-4000-8000-000000000001']);
  } finally {
    await cleanup();
  }
});

test('withTransaction applies Supabase RLS claims before transactional work', async () => {
  const { FakePool, postgres, cleanup } = loadPostgresWithFakePool();
  try {
    await postgres.runWithRlsContext('00000000-0000-4000-8000-000000000002', () => postgres.withTransaction(async (client) => {
      await client.query('insert into public.tasks (owner_id, content) values ($1, $2)', ['owner', 'task']);
    }));

    const client = FakePool.instances[0].clients[0];
    assert.equal(client.released, true);
    assert.deepEqual(client.calls.map((call) => call.text), [
      'BEGIN',
      `select
       set_config('request.jwt.claim.sub', $1, true),
       set_config('request.jwt.claim.role', 'authenticated', true)`,
      'insert into public.tasks (owner_id, content) values ($1, $2)',
      'COMMIT',
    ]);
    assert.deepEqual(client.calls[1].params, ['00000000-0000-4000-8000-000000000002']);
  } finally {
    await cleanup();
  }
});
