const test = require('node:test');
const assert = require('node:assert/strict');

const databaseUrl = process.env.POSTGRES_RLS_TEST_DATABASE_URL || '';
const ownerA = process.env.POSTGRES_RLS_TEST_OWNER_A || '';
const ownerB = process.env.POSTGRES_RLS_TEST_OWNER_B || '';
const requireLiveRls = /^(1|true|yes)$/i.test(
  process.env.POSTGRES_RLS_TEST_REQUIRED ||
  process.env.CI_REQUIRE_POSTGRES_LIVE_RLS ||
  '',
);
const skipReason = !databaseUrl
  ? 'POSTGRES_RLS_TEST_DATABASE_URL is not set'
  : (!ownerA || !ownerB)
      ? 'POSTGRES_RLS_TEST_OWNER_A and POSTGRES_RLS_TEST_OWNER_B must identify existing auth.users rows'
      : false;

let postgres;

function pg() {
  if (!postgres) postgres = require('../lib/postgres');
  return postgres;
}

async function setDatabaseUrlForTest(fn) {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  const originalApiRole = process.env.DATABASE_API_ROLE;
  process.env.DATABASE_URL = databaseUrl;
  process.env.DATABASE_API_ROLE = process.env.DATABASE_API_ROLE || 'yenedesk_api';
  const { closePool } = pg();
  try {
    return await fn();
  } finally {
    await closePool();
    if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabaseUrl;
    if (originalApiRole === undefined) delete process.env.DATABASE_API_ROLE;
    else process.env.DATABASE_API_ROLE = originalApiRole;
  }
}

async function asOwner(ownerId, fn) {
  const { runWithRlsContext } = pg();
  return runWithRlsContext(ownerId, fn);
}

async function cleanup(ownerId, suffix) {
  const { query } = pg();
  await asOwner(ownerId, async () => {
    await query('delete from public.ai_messages where content like $1', [`%${suffix}%`]);
    await query('delete from public.ai_conversations where external_key = $1', [`rls-${suffix}`]);
    await query('delete from public.message_ingestions where provider_message_id = $1', [`msg-${suffix}`]);
    await query('delete from public.telegram_bindings where chat_id = $1', [`chat-${suffix}`]);
    await query(
      `delete from public.user_secrets
        where namespace = 'telegram'
          and ciphertext->>'rls_test' = $1`,
      [suffix],
    );
    await query('delete from public.finance_transactions where note = $1', [`rls-${suffix}`]);
    await query('delete from public.finance_budgets where month = $1', ['2099-01']);
    await query('delete from public.finance_recurring where note = $1', [`rls-${suffix}`]);
    await query('delete from public.finance_import_batches where file_name = $1', [`rls-${suffix}.csv`]);
    await query('delete from public.finance_categories where name = $1', [`rls-${suffix}`]);
    await query('delete from public.meal_plans where note = $1', [`rls-${suffix}`]);
    await query('delete from public.meal_recipes where title = $1', [`rls-${suffix}`]);
    await query('delete from public.note_tags where tag = $1', [`rls-${suffix}`]);
    await query('delete from public.note_revisions where title = $1', [`rls-${suffix}`]);
    await query('delete from public.notes_vec_meta where content_hash = $1', [`rls-${suffix}`]);
    await query('delete from public.tasks where content = $1', [`rls-${suffix}`]);
    await query('delete from public.notes where title = $1', [`rls-${suffix}`]);
  });
}

async function createFixture(ownerId, suffix) {
  const { query } = pg();
  return asOwner(ownerId, async () => {
    const note = await query(
      `insert into public.notes (owner_id, title, content_text)
       values ($1, $2, $3)
       returning id`,
      [ownerId, `rls-${suffix}`, `rls-${suffix}`],
    );
    await query(
      'insert into public.note_tags (owner_id, note_id, tag) values ($1, $2, $3)',
      [ownerId, note.rows[0].id, `rls-${suffix}`],
    );
    await query(
      'insert into public.note_revisions (owner_id, note_id, title, content_html) values ($1, $2, $3, $4)',
      [ownerId, note.rows[0].id, `rls-${suffix}`, `<p>rls-${suffix}</p>`],
    );
    await query(
      'insert into public.notes_vec_meta (owner_id, note_id, model, content_hash) values ($1, $2, $3, $4)',
      [ownerId, note.rows[0].id, 'rls-test', `rls-${suffix}`],
    );

    const task = await query(
      'insert into public.tasks (owner_id, content) values ($1, $2) returning id',
      [ownerId, `rls-${suffix}`],
    );
    const category = await query(
      `insert into public.finance_categories (owner_id, name, kind)
       values ($1, $2, 'expense')
       returning id`,
      [ownerId, `rls-${suffix}`],
    );
    const importBatch = await query(
      `insert into public.finance_import_batches (owner_id, file_name, count, source)
       values ($1, $2, 1, 'rls-test')
       returning id`,
      [ownerId, `rls-${suffix}.csv`],
    );
    await query(
      `insert into public.finance_transactions (owner_id, category_id, amount, date, note, import_batch_id)
       values ($1, $2, 1, current_date, $3, $4)`,
      [ownerId, category.rows[0].id, `rls-${suffix}`, importBatch.rows[0].id],
    );
    await query(
      'insert into public.finance_budgets (owner_id, category_id, month, amount) values ($1, $2, $3, 10)',
      [ownerId, category.rows[0].id, '2099-01'],
    );
    await query(
      `insert into public.finance_recurring (owner_id, category_id, amount, recurrence_rule, next_due_date, note)
       values ($1, $2, 1, 'monthly@09:00', current_date, $3)`,
      [ownerId, category.rows[0].id, `rls-${suffix}`],
    );

    const recipe = await query(
      'insert into public.meal_recipes (owner_id, title) values ($1, $2) returning id',
      [ownerId, `rls-${suffix}`],
    );
    await query(
      `insert into public.meal_plans (owner_id, date, type, recipe_id, note)
       values ($1, current_date, 'dinner', $2, $3)`,
      [ownerId, recipe.rows[0].id, `rls-${suffix}`],
    );

    const conversation = await query(
      `insert into public.ai_conversations (owner_id, surface, external_key, title)
       values ($1, 'test', $2, $3)
       returning id`,
      [ownerId, `rls-${suffix}`, `rls-${suffix}`],
    );
    const ingestion = await query(
      `insert into public.message_ingestions (
         owner_id, provider, provider_user_id, provider_chat_id, provider_message_id, raw_text, draft_actions_json, status
       ) values ($1, 'telegram', $2, $3, $4, $5, '[]'::jsonb, 'pending')
       returning id`,
      [ownerId, `user-${suffix}`, `chat-${suffix}`, `msg-${suffix}`, `rls-${suffix}`],
    );
    await query(
      `insert into public.ai_messages (owner_id, conversation_id, role, content, ingestion_id)
       values ($1, $2, 'assistant', $3, $4)`,
      [ownerId, conversation.rows[0].id, `rls-${suffix}`, ingestion.rows[0].id],
    );
    await query(
      `insert into public.telegram_bindings (owner_id, telegram_user_id, chat_id, username)
       values ($1, $2, $3, $4)`,
      [ownerId, `tg-${suffix}`, `chat-${suffix}`, `rls-${suffix}`],
    );
    await query(
      `insert into public.user_secrets (owner_id, namespace, ciphertext)
       values ($1, 'telegram', $2::jsonb)`,
      [ownerId, JSON.stringify({ v: 1, key_id: 'rls-test', rls_test: suffix })],
    );

    return {
      noteId: note.rows[0].id,
      taskId: task.rows[0].id,
      categoryId: category.rows[0].id,
      importBatchId: importBatch.rows[0].id,
      recipeId: recipe.rows[0].id,
      conversationId: conversation.rows[0].id,
      ingestionId: ingestion.rows[0].id,
    };
  });
}

async function countRows(ownerId, table, idColumn, id) {
  const { query } = pg();
  const result = await asOwner(ownerId, () => query(
    `select count(*)::int as count from ${table} where ${idColumn} = $1`,
    [id],
  ));
  return result.rows[0].count;
}

async function expectForeignKeyIsolation(ownerId, sql, params) {
  const { query } = pg();
  await assert.rejects(
    () => asOwner(ownerId, () => query(sql, params)),
    /foreign key|violates row-level security|insert or update on table/i,
  );
}

test('live Postgres RLS blocks cross-user data and relationship references', { skip: requireLiveRls ? false : skipReason }, async () => {
  if (skipReason) {
    assert.fail(`${skipReason}; live RLS is required when POSTGRES_RLS_TEST_REQUIRED=1`);
  }

  await setDatabaseUrlForTest(async () => {
    const {
      assertDatabaseRoleSafety,
      query,
      runRlsReadinessProbe,
    } = pg();

    await assertDatabaseRoleSafety();
    assert.deepEqual(await runRlsReadinessProbe(), { ownerA: ['owner-a'], ownerB: ['owner-b'] });

    const suffix = `p0-${Date.now()}`;
    const suffixA = `${suffix}-a`;
    const suffixB = `${suffix}-b`;

    await cleanup(ownerA, suffixA);
    await cleanup(ownerB, suffixB);
    try {
      const rowA = await createFixture(ownerA, suffixA);
      const rowB = await createFixture(ownerB, suffixB);

      for (const [table, idColumn, id] of [
        ['public.notes', 'id', rowB.noteId],
        ['public.tasks', 'id', rowB.taskId],
        ['public.finance_categories', 'id', rowB.categoryId],
        ['public.meal_recipes', 'id', rowB.recipeId],
        ['public.ai_conversations', 'id', rowB.conversationId],
        ['public.message_ingestions', 'id', rowB.ingestionId],
        ['public.telegram_bindings', 'chat_id', `chat-${suffixB}`],
      ]) {
        assert.equal(await countRows(ownerA, table, idColumn, id), 0, `${table} leaks cross-owner rows`);
      }

      const secretCount = await asOwner(ownerA, () => query(
        `select count(*)::int as count
           from public.user_secrets
          where namespace = 'telegram'
            and ciphertext->>'rls_test' = $1`,
        [suffixB],
      ));
      assert.equal(secretCount.rows[0].count, 0, 'public.user_secrets leaks cross-owner rows');

      const updateB = await asOwner(ownerA, () => query(
        'update public.notes set title = title || $1 where id = $2',
        ['-bad', rowB.noteId],
      ));
      assert.equal(updateB.rowCount, 0, 'cross-owner note update should be hidden by RLS');
      const deleteB = await asOwner(ownerA, () => query(
        'delete from public.tasks where id = $1',
        [rowB.taskId],
      ));
      assert.equal(deleteB.rowCount, 0, 'cross-owner task delete should be hidden by RLS');

      await expectForeignKeyIsolation(
        ownerA,
        'insert into public.note_tags (owner_id, note_id, tag) values ($1, $2, $3)',
        [ownerA, rowB.noteId, `bad-${suffix}`],
      );
      await expectForeignKeyIsolation(
        ownerA,
        'insert into public.tasks (owner_id, content, parent_task_id) values ($1, $2, $3)',
        [ownerA, `bad-${suffix}`, rowB.taskId],
      );
      await expectForeignKeyIsolation(
        ownerA,
        'insert into public.finance_transactions (owner_id, category_id, amount, date, note) values ($1, $2, 1, current_date, $3)',
        [ownerA, rowB.categoryId, `bad-${suffix}`],
      );
      await expectForeignKeyIsolation(
        ownerA,
        'insert into public.finance_budgets (owner_id, category_id, month, amount) values ($1, $2, $3, 1)',
        [ownerA, rowB.categoryId, '2099-02'],
      );
      await expectForeignKeyIsolation(
        ownerA,
        `insert into public.finance_recurring (owner_id, category_id, amount, recurrence_rule, next_due_date, note)
         values ($1, $2, 1, 'monthly@09:00', current_date, $3)`,
        [ownerA, rowB.categoryId, `bad-${suffix}`],
      );
      await expectForeignKeyIsolation(
        ownerA,
        `insert into public.meal_plans (owner_id, date, type, recipe_id, note)
         values ($1, current_date, 'dinner', $2, $3)`,
        [ownerA, rowB.recipeId, `bad-${suffix}`],
      );
      await expectForeignKeyIsolation(
        ownerA,
        `insert into public.ai_messages (owner_id, conversation_id, role, content)
         values ($1, $2, 'assistant', $3)`,
        [ownerA, rowB.conversationId, `bad-${suffix}`],
      );
      await expectForeignKeyIsolation(
        ownerA,
        `insert into public.ai_messages (owner_id, conversation_id, role, content, ingestion_id)
         values ($1, $2, 'assistant', $3, $4)`,
        [ownerA, rowA.conversationId, `bad-${suffix}`, rowB.ingestionId],
      );
    } finally {
      await cleanup(ownerA, suffixA);
      await cleanup(ownerB, suffixB);
    }
  });
});
