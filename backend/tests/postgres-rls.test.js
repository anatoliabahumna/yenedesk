const test = require('node:test');
const assert = require('node:assert/strict');

function loadPostgresWithFakePool() {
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
