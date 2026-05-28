const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const backendRoot = path.resolve(__dirname, '..');

function clearCloudWorkspaceModules() {
  for (const cacheKey of Object.keys(require.cache)) {
    if (cacheKey.startsWith(backendRoot) && !cacheKey.includes(`${path.sep}tests${path.sep}`)) {
      delete require.cache[cacheKey];
    }
  }
}

function loadCloudWorkspaceWithFakePostgres(fakePostgres) {
  clearCloudWorkspaceModules();
  const postgresPath = require.resolve('../lib/postgres');
  require.cache[postgresPath] = {
    id: postgresPath,
    filename: postgresPath,
    loaded: true,
    exports: fakePostgres,
  };
  const workspace = require('../lib/cloud-workspace');
  return {
    workspace,
    cleanup: clearCloudWorkspaceModules,
  };
}

test('cloud applyIngestion claims pending rows before applying actions', async () => {
  const calls = [];
  const client = {
    async query(text, params = []) {
      calls.push({ text, params });
      if (text.includes("set status = 'applying'")) {
        return {
          rows: [{
            id: 7,
            owner_id: 'owner-a',
            draft_actions_json: [],
            status: 'applying',
            expires_at: new Date(Date.now() + 60_000).toISOString(),
          }],
          rowCount: 1,
        };
      }
      if (text.includes("set status = 'applied'")) {
        return {
          rows: [{
            id: 7,
            owner_id: 'owner-a',
            draft_actions_json: [],
            status: 'applied',
            expires_at: new Date(Date.now() + 60_000).toISOString(),
          }],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    },
  };
  const { workspace, cleanup } = loadCloudWorkspaceWithFakePostgres({
    withTransaction: (fn) => fn(client),
  });
  try {
    const result = await workspace.applyIngestion('owner-a', 7);
    assert.equal(result.ingestion.status, 'applied');
    assert.equal(calls[0].text.includes("status = 'pending'"), true);
    assert.equal(calls[0].text.includes('expires_at > now()'), true);
  } finally {
    cleanup();
  }
});

test('cloud AI observer records usage, duration, cost, and status', async () => {
  const calls = [];
  const { workspace, cleanup } = loadCloudWorkspaceWithFakePostgres({
    async query(text, params = []) {
      calls.push({ text, params });
      return { rows: [], rowCount: 1 };
    },
  });
  try {
    workspace.makeAIObserver('owner-a').record({
      request_id: 'req-ai-1',
      surface: 'web',
      call_purpose: 'chat',
      provider: 'openai',
      adapter: 'openai-compatible',
      model: 'gpt-4o-mini',
      started_at: 1000,
      finished_at: 1750,
      response: {
        usage: { prompt_tokens: 1000, completion_tokens: 2000 },
        status_code: 200,
        finish_reason: 'stop',
        toolCalls: [{ name: 'query_data' }],
      },
      retry_count: 1,
    });

    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(calls.length, 1);
    assert.match(calls[0].text, /insert into public\.ai_calls/);
    assert.equal(calls[0].params[0], 'owner-a');
    assert.equal(calls[0].params[1], 'req-ai-1');
    assert.equal(calls[0].params[7], 1000);
    assert.equal(calls[0].params[8], 2000);
    assert.equal(calls[0].params[11], 0.00135);
    assert.equal(calls[0].params[12], 750);
    assert.equal(calls[0].params[13], 200);
    assert.equal(calls[0].params[14], 1);
    assert.equal(calls[0].params[16], 1);
  } finally {
    cleanup();
  }
});

test('cloud applyIngestion rejects replayed or expired captures before applying actions', async (t) => {
  const cases = [
    {
      name: 'already applied',
      existing: { status: 'applied', expires_at: new Date(Date.now() + 60_000).toISOString() },
      message: /already applied/,
    },
    {
      name: 'expired',
      existing: { status: 'pending', expires_at: new Date(Date.now() - 60_000).toISOString() },
      message: /already expired/,
    },
  ];

  for (const scenario of cases) {
    await t.test(scenario.name, async () => {
      const calls = [];
      const client = {
        async query(text, params = []) {
          calls.push({ text, params });
          if (text.includes("set status = 'applying'")) return { rows: [], rowCount: 0 };
          if (text.includes('from public.message_ingestions')) {
            return { rows: [scenario.existing], rowCount: 1 };
          }
          throw new Error(`Unexpected query: ${text}`);
        },
      };
      const { workspace, cleanup } = loadCloudWorkspaceWithFakePostgres({
        withTransaction: (fn) => fn(client),
      });
      try {
        await assert.rejects(() => workspace.applyIngestion('owner-a', 7), scenario.message);
        assert.equal(calls.some((call) => call.text.includes('insert into public.tasks')), false);
      } finally {
        cleanup();
      }
    });
  }
});

test('cloud createIngestion does not reopen terminal source-message conflicts', async () => {
  const calls = [];
  const existing = {
    id: 7,
    owner_id: 'owner-a',
    provider: 'telegram',
    provider_chat_id: 'chat-1',
    provider_message_id: '123',
    draft_actions_json: [{ kind: 'task', content: 'already saved' }],
    status: 'applied',
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  };
  const { workspace, cleanup } = loadCloudWorkspaceWithFakePostgres({
    async one(text, params = []) {
      calls.push({ text, params });
      if (text.includes('insert into public.message_ingestions')) return null;
      if (text.includes('from public.message_ingestions')) return existing;
      throw new Error(`Unexpected query: ${text}`);
    },
  });
  try {
    const result = await workspace.createIngestion('owner-a', {
      provider: 'telegram',
      providerUserId: 'user-1',
      providerChatId: 'chat-1',
      providerMessageId: '123',
      rawText: 'save this twice',
      draftActions: [{ kind: 'task', content: 'duplicate' }],
    });

    assert.equal(result.status, 'applied');
    assert.deepEqual(result.draft_actions, [{ kind: 'task', content: 'already saved' }]);
    assert.equal(calls.length, 2);
    assert.match(calls[0].text, /on conflict \(owner_id, provider, provider_chat_id, provider_message_id\)/);
    assert.match(calls[0].text, /where public\.message_ingestions\.status = 'pending'/);
    assert.match(calls[0].text, /public\.message_ingestions\.expires_at > now\(\)/);
    assert.equal(calls[1].params[3], '123');
  } finally {
    cleanup();
  }
});

test('cloud applyIngestion concurrent claims apply mutations at most once', async () => {
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const calls = [];
  let status = 'pending';
  let transactionWrites = 0;
  let taskDeletes = 0;

  function makeClient() {
    return {
      async query(text, params = []) {
        calls.push({ text, params });
        if (text.includes("set status = 'applying'")) {
          if (status !== 'pending') return { rows: [], rowCount: 0 };
          status = 'applying';
          return {
            rows: [{
              id: 7,
              owner_id: 'owner-a',
              draft_actions_json: [
                { kind: 'expense', amount: 12, category_name: 'Race', date: '2026-05-27' },
                { kind: 'delete_task', target_id: 99 },
              ],
              status,
              expires_at: expiresAt,
            }],
            rowCount: 1,
          };
        }
        if (text.includes('from public.message_ingestions')) {
          return { rows: [{ status, expires_at: expiresAt }], rowCount: 1 };
        }
        if (text.includes('from public.finance_categories')) {
          return { rows: [{ id: 5 }], rowCount: 1 };
        }
        if (text.includes('insert into public.finance_transactions')) {
          transactionWrites += 1;
          return { rows: [{ id: transactionWrites }], rowCount: 1 };
        }
        if (text.includes('insert into public.user_settings')) {
          return { rows: [], rowCount: 1 };
        }
        if (text.includes('set deleted_at = now()') && text.includes('from public.tasks') === false) {
          taskDeletes += 1;
          return { rows: [], rowCount: 1 };
        }
        if (text.includes("set status = 'applied'")) {
          status = 'applied';
          return {
            rows: [{
              id: 7,
              owner_id: 'owner-a',
              draft_actions_json: [],
              status,
              expires_at: expiresAt,
            }],
            rowCount: 1,
          };
        }
        throw new Error(`Unexpected query: ${text}`);
      },
    };
  }

  const { workspace, cleanup } = loadCloudWorkspaceWithFakePostgres({
    withTransaction: (fn) => fn(makeClient()),
  });
  try {
    const results = await Promise.allSettled([
      workspace.applyIngestion('owner-a', 7),
      workspace.applyIngestion('owner-a', 7),
    ]);
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(results.filter((result) => result.status === 'rejected').length, 1);
    assert.equal(transactionWrites, 1);
    assert.equal(taskDeletes, 1);
    assert.equal(status, 'applied');
  } finally {
    cleanup();
  }
});

test('cloud createTask rejects a parent task owned by another user before insert', async () => {
  const calls = [];
  const client = {
    async query(text, params = []) {
      calls.push({ text, params });
      if (text.includes('from public.tasks where owner_id = $1 and id = $2')) {
        return { rows: [], rowCount: 0 };
      }
      throw new Error(`Unexpected query: ${text}`);
    },
  };
  const { workspace, cleanup } = loadCloudWorkspaceWithFakePostgres({
    withTransaction: (fn) => fn(client),
  });
  try {
    await assert.rejects(
      () => workspace.createTask('owner-a', { content: 'Child', parent_task_id: 99 }),
      /Parent task not found/,
    );
    assert.equal(calls.some((call) => call.text.includes('insert into public.tasks')), false);
  } finally {
    cleanup();
  }
});

test('cloud createTask rejects recurrence rules while cloud scheduler is unavailable', async () => {
  const calls = [];
  const client = {
    async query(text, params = []) {
      calls.push({ text, params });
      throw new Error(`Unexpected query: ${text}`);
    },
  };
  const { workspace, cleanup } = loadCloudWorkspaceWithFakePostgres({
    withTransaction: (fn) => fn(client),
  });
  try {
    await assert.rejects(
      () => workspace.createTask('owner-a', { content: 'Pay rent', recurrence_rule: 'monthly:1@09:00' }),
      /Recurrence is unavailable in cloud beta/,
    );
    await assert.rejects(
      () => workspace.createTask('owner-a', { content: 'Standup every weekday' }),
      /Recurrence is unavailable in cloud beta/,
    );
    assert.equal(calls.some((call) => call.text.includes('insert into public.tasks')), false);
  } finally {
    cleanup();
  }
});

test('cloud applyIngestion rejects recurring finance actions before mutation', async () => {
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const calls = [];
  const client = {
    async query(text, params = []) {
      calls.push({ text, params });
      if (text.includes("set status = 'applying'")) {
        return {
          rows: [{
            id: 7,
            owner_id: 'owner-a',
            draft_actions_json: [
              {
                kind: 'expense',
                amount: 12,
                category_name: 'Rent',
                recurrence_rule: 'monthly:1@09:00',
              },
            ],
            status: 'applying',
            expires_at: expiresAt,
          }],
          rowCount: 1,
        };
      }
      throw new Error(`Unexpected query: ${text}`);
    },
  };
  const { workspace, cleanup } = loadCloudWorkspaceWithFakePostgres({
    withTransaction: (fn) => fn(client),
  });
  try {
    await assert.rejects(
      () => workspace.applyIngestion('owner-a', 7),
      /Recurrence is unavailable in cloud beta/,
    );
    assert.equal(calls.some((call) => call.text.includes('insert into public.finance_transactions')), false);
    assert.equal(calls.some((call) => call.text.includes('insert into public.finance_recurring')), false);
  } finally {
    cleanup();
  }
});

test('cloud finance related-ID helpers reject cross-owner IDs before insert', async () => {
  const calls = [];
  const client = {
    async query(text, params = []) {
      calls.push({ text, params });
      if (text.includes('from public.finance_categories')) return { rows: [], rowCount: 0 };
      if (text.includes('from public.finance_import_batches')) return { rows: [], rowCount: 0 };
      throw new Error(`Unexpected query: ${text}`);
    },
  };
  const { workspace, cleanup } = loadCloudWorkspaceWithFakePostgres({});
  try {
    await assert.rejects(
      () => workspace.assertOwnedFinanceCategory('owner-a', 10, client),
      /Category not found/,
    );
    await assert.rejects(
      () => workspace.assertOwnedFinanceImportBatch('owner-a', 11, client),
      /Import batch not found/,
    );
    assert.equal(calls.some((call) => call.text.includes('insert into public.finance_transactions')), false);
    assert.deepEqual(calls.map((call) => call.params), [['owner-a', 10], ['owner-a', 11]]);
  } finally {
    cleanup();
  }
});

test('cloud export returns only owner-scoped data and redacts secret ciphertext', async () => {
  const calls = [];
  const client = {
    async query(text, params = []) {
      calls.push({ text, params });
      assert.deepEqual(params, ['owner-a']);
      assert.match(text, /(owner_id|id)\s*=\s*\$1/);

      if (text.includes('from public.profiles')) {
        return { rows: [{ id: 'owner-a', email: 'a@example.test' }], rowCount: 1 };
      }
      if (text.includes('from public.notes ')) {
        return {
          rows: [
            { owner_id: 'owner-a', id: 1, title: 'Owner A note' },
          ],
          rowCount: 1,
        };
      }
      if (text.includes('from public.user_secrets')) {
        return {
          rows: [
            { namespace: 'ai', configured: true, updated_at: '2026-05-27T00:00:00.000Z' },
          ],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    },
  };
  const { workspace, cleanup } = loadCloudWorkspaceWithFakePostgres({
    withTransaction: (fn) => fn(client),
  });
  try {
    const payload = await workspace.exportOwnerData('owner-a');
    const serialized = JSON.stringify(payload);

    assert.equal(payload.owner_id, 'owner-a');
    assert.equal(payload.data.profile.email, 'a@example.test');
    assert.deepEqual(payload.data.notes, [{ owner_id: 'owner-a', id: 1, title: 'Owner A note' }]);
    assert.deepEqual(payload.data.user_secrets, [{ namespace: 'ai', configured: true, updated_at: '2026-05-27T00:00:00.000Z' }]);
    assert.equal(serialized.includes('owner-b'), false);
    assert.equal(serialized.includes('"ciphertext":'), false);
    assert.equal(calls.length > 10, true);
  } finally {
    cleanup();
  }
});

test('cloud account deletion removes owner rows including encrypted user secrets', async () => {
  const calls = [];
  const client = {
    async query(text, params = []) {
      calls.push({ text, params });
      assert.equal(params[0], 'owner-a');
      assert.equal(text.includes('auth.users'), false);
      return { rows: [], rowCount: 1 };
    },
  };
  const { workspace, cleanup } = loadCloudWorkspaceWithFakePostgres({
    withTransaction: (fn) => fn(client),
  });
  try {
    const result = await workspace.deleteOwnerData('owner-a');
    const tombstoneWrites = calls.filter((call) => call.text.includes('insert into public.deleted_accounts'));
    const userSecretDeletes = calls.filter((call) => call.text.includes('delete from public.user_secrets'));
    const deletedTables = calls
      .filter((call) => call.text.startsWith('delete from public.'))
      .map((call) => /delete from public\.([a-z_]+)/.exec(call.text)?.[1])
      .filter(Boolean);

    assert.equal(tombstoneWrites.length, 1);
    assert.deepEqual(tombstoneWrites[0].params, ['owner-a']);
    assert.deepEqual(userSecretDeletes.map((call) => call.params), [
      ['owner-a', 'ai'],
      ['owner-a', 'telegram'],
    ]);
    assert.equal(deletedTables.includes('telegram_bindings'), true);
    assert.equal(deletedTables.includes('ai_messages'), true);
    assert.equal(deletedTables.includes('notes_vec_meta'), true);
    assert.equal(deletedTables.includes('message_ingestions'), true);
    assert.equal(deletedTables.includes('profiles'), true);
    assert.equal(result.auth_user_deleted, false);
    assert.match(result.auth_user_note, /blocks this Supabase user ID/);
    assert.equal(result.deleted.user_secrets, 'deleted via secret store');
  } finally {
    cleanup();
  }
});

test('cloud account deletion tombstone blocks deleted owners at app layer', async () => {
  const calls = [];
  const { workspace, cleanup } = loadCloudWorkspaceWithFakePostgres({
    async one(text, params = []) {
      calls.push({ text, params });
      assert.equal(params[0], 'owner-a');
      assert.match(text, /from public\.deleted_accounts/);
      return { owner_id: 'owner-a' };
    },
  });
  try {
    assert.equal(await workspace.isAccountDeleted('owner-a'), true);
    assert.equal(calls.length, 1);
  } finally {
    cleanup();
  }
});
