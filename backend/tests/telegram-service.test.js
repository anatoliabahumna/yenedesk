const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

function clearBackendModules() {
  for (const key of Object.keys(require.cache)) {
    if (key.includes(`${path.sep}backend${path.sep}`)) {
      delete require.cache[key];
    }
  }
}

function cleanupDatabaseFiles(dbPath) {
  for (const suffix of ['', '-shm', '-wal']) {
    try {
      fs.rmSync(`${dbPath}${suffix}`, { force: true });
    } catch {}
  }
}

/**
 * Create a fetch mock that simulates Fireworks + Telegram API responses.
 *
 * Supports both the old capture_items format and the new multi-tool format.
 * Pass either `fireworksItems` (legacy) or `fireworksToolCall` (new) to
 * control the Fireworks response.
 */
function createFetchMock({
  fireworksItems,
  fireworksToolCall,
  fireworksToolCalls,
  fireworksTextContent,
  fireworksResponses,
  fireworksStatus = 200,
  telegramMessageId = 901,
}) {
  const calls = [];
  const queuedResponses = Array.isArray(fireworksResponses) ? [...fireworksResponses] : null;

  function buildFireworksMessage({
    items,
    toolCall,
    toolCalls,
    textContent,
  } = {}) {
    if (textContent) {
      return { content: textContent };
    }

    const calls = toolCalls || (toolCall ? [toolCall] : null);
    if (calls) {
      return {
        tool_calls: calls.map((call) => ({
            function: {
              name: call.name,
              arguments: JSON.stringify(call.arguments),
            },
          })),
      };
    }

    return {
      tool_calls: [
        {
          function: {
            name: 'capture_items',
            arguments: JSON.stringify({ items: items || [] }),
          },
        },
      ],
    };
  }

  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });

    if (url.includes('api.fireworks.ai')) {
      if (fireworksStatus !== 200) {
        return new Response('error', { status: fireworksStatus });
      }

      const queued = queuedResponses?.shift();
      const message = buildFireworksMessage(
        queued || {
          items: fireworksItems,
          toolCall: fireworksToolCall,
          toolCalls: fireworksToolCalls,
          textContent: fireworksTextContent,
        },
      );

      return new Response(
        JSON.stringify({ choices: [{ message }] }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    }

    if (url.includes('/sendMessage')) {
      return new Response(
        JSON.stringify({
          ok: true,
          result: { message_id: telegramMessageId },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    }

    if (url.includes('/answerCallbackQuery') || url.includes('/editMessageText')) {
      return new Response(
        JSON.stringify({ ok: true, result: true }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    }

    throw new Error(`Unhandled fetch URL in test: ${url}`);
  };

  return { calls, fetchImpl };
}

function loadTelegramTestContext() {
  const dbPath = path.join(
    os.tmpdir(),
    `yenedesk-telegram-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`,
  );

  process.env.DATABASE_PATH = dbPath;
  process.env.FIREWORKS_API_KEY = 'test-key';
  process.env.FIREWORKS_MODEL = 'test-model';
  process.env.TELEGRAM_BOT_TOKEN = 'telegram-token';
  process.env.TELEGRAM_ALLOWED_USER_ID = '12345';
  process.env.TELEGRAM_WEBHOOK_SECRET = 'telegram-secret';
  process.env.APP_BASE_URL = 'https://example.test';

  clearBackendModules();

  const db = require('../database');
  const { handleTelegramUpdate } = require('../lib/integrations/telegram-service');

  return {
    db,
    dbPath,
    handleTelegramUpdate,
    teardown() {
      db.close();
      cleanupDatabaseFiles(dbPath);
      delete process.env.DATABASE_PATH;
    },
  };
}

function makeMessage(messageId, text) {
  return {
    message: {
      message_id: messageId,
      text,
      from: { id: 12345 },
      chat: { id: 555 },
    },
  };
}

function makeCallback(callbackId, data, messageId = 901) {
  return {
    callback_query: {
      id: callbackId,
      data,
      from: { id: 12345 },
      message: {
        message_id: messageId,
        chat: { id: 555 },
      },
    },
  };
}

function getConversationMessages(db) {
  return db
    .prepare(
      `SELECT c.surface, c.external_key, m.role, m.content
       FROM ai_conversations c
       JOIN ai_messages m ON m.conversation_id = c.id
       ORDER BY m.id`,
    )
    .all();
}

const overrides = {
  config: { apiKey: 'test-key', model: 'test-model' },
};

// ---------------------------------------------------------------------------
// Existing tests (capture_items flow)
// ---------------------------------------------------------------------------

test('message update creates a pending ingestion preview', async () => {
  const context = loadTelegramTestContext();
  const { fetchImpl } = createFetchMock({
    fireworksItems: [
      {
        kind: 'reminder',
        content: 'Pay the electricity bill',
        due_date: null,
      },
    ],
  });

  try {
    const result = await context.handleTelegramUpdate(
      makeMessage(1001, 'remind me to pay the electricity bill'),
      { fetchImpl, ...overrides },
    );

    assert.equal(result.status, 'pending');

    const ingestion = context.db
      .prepare('SELECT * FROM message_ingestions WHERE provider_message_id = ?')
      .get('1001');

    assert.equal(ingestion.status, 'pending');
    assert.equal(ingestion.preview_message_id, '901');
  } finally {
    context.teardown();
  }
});

test('unauthorized users are ignored', async () => {
  const context = loadTelegramTestContext();
  const { calls, fetchImpl } = createFetchMock({
    fireworksItems: [
      { kind: 'note', title: 'Ignored', content: 'This should never be parsed.' },
    ],
  });

  try {
    const result = await context.handleTelegramUpdate(
      {
        message: {
          message_id: 1002,
          text: 'save this',
          from: { id: 99999 },
          chat: { id: 555 },
        },
      },
      { fetchImpl, ...overrides },
    );

    assert.equal(result.reason, 'unauthorized');
    assert.equal(calls.length, 0);
    assert.equal(
      context.db.prepare('SELECT COUNT(*) AS count FROM message_ingestions').get().count,
      0,
    );
    assert.deepEqual(getConversationMessages(context.db), []);
  } finally {
    context.teardown();
  }
});

test('confirm callback applies notes, journals, and reminders', async () => {
  const context = loadTelegramTestContext();
  const { fetchImpl } = createFetchMock({
    fireworksItems: [
      { kind: 'note', title: 'Project note', content: 'The export view needs a cleaner layout.' },
      { kind: 'journal', title: 'Daily reflection', content: 'I felt more focused after reducing noise in the dashboard.' },
      { kind: 'reminder', content: 'Send the design recap', due_date: null },
    ],
  });

  try {
    const pending = await context.handleTelegramUpdate(
      makeMessage(1003, 'note that the export view needs a cleaner layout, journal that I felt focused today, and remind me to send the design recap'),
      { fetchImpl, ...overrides },
    );

    const callbackResult = await context.handleTelegramUpdate(
      makeCallback('callback-1', `ingestion:confirm:${pending.ingestionId}`),
      { fetchImpl, ...overrides },
    );

    assert.equal(callbackResult, 'applied');
    assert.equal(context.db.prepare('SELECT COUNT(*) AS count FROM notes').get().count, 2);
    assert.equal(
      context.db.prepare("SELECT COUNT(*) AS count FROM notes WHERE kind = 'journal'").get().count,
      1,
    );
    assert.equal(
      context.db.prepare("SELECT COUNT(*) AS count FROM tasks WHERE type = 'reminder'").get().count,
      1,
    );
    assert.equal(
      context.db.prepare('SELECT status FROM message_ingestions WHERE id = ?').get(pending.ingestionId).status,
      'applied',
    );
  } finally {
    context.teardown();
  }
});

test('cancel callback leaves records unchanged', async () => {
  const context = loadTelegramTestContext();
  const { fetchImpl } = createFetchMock({
    fireworksItems: [
      { kind: 'journal', title: 'Evening journal', content: 'I want to keep tomorrow calmer.' },
    ],
  });

  try {
    const pending = await context.handleTelegramUpdate(
      makeMessage(1004, 'journal that I want to keep tomorrow calmer'),
      { fetchImpl, ...overrides },
    );

    const callbackResult = await context.handleTelegramUpdate(
      makeCallback('callback-2', `ingestion:cancel:${pending.ingestionId}`),
      { fetchImpl, ...overrides },
    );

    assert.equal(callbackResult, 'cancelled');
    assert.equal(context.db.prepare('SELECT COUNT(*) AS count FROM notes').get().count, 0);
    assert.equal(context.db.prepare('SELECT COUNT(*) AS count FROM tasks').get().count, 0);
    assert.equal(
      context.db.prepare('SELECT status FROM message_ingestions WHERE id = ?').get(pending.ingestionId).status,
      'cancelled',
    );
  } finally {
    context.teardown();
  }
});

test('Fireworks failures create a failed ingestion and no workspace records', async () => {
  const context = loadTelegramTestContext();
  const { fetchImpl } = createFetchMock({ fireworksStatus: 500 });

  try {
    const result = await context.handleTelegramUpdate(
      makeMessage(1005, 'save this if you can'),
      { fetchImpl, ...overrides },
    );

    assert.equal(result.reason, 'fireworks_error');
    assert.equal(
      context.db.prepare('SELECT status FROM message_ingestions WHERE provider_message_id = ?').get('1005').status,
      'failed',
    );
    assert.equal(context.db.prepare('SELECT COUNT(*) AS count FROM notes').get().count, 0);
    assert.equal(context.db.prepare('SELECT COUNT(*) AS count FROM tasks').get().count, 0);
  } finally {
    context.teardown();
  }
});

// ---------------------------------------------------------------------------
// Conversational messages (no tool call)
// ---------------------------------------------------------------------------

test('conversational message sends reply without creating ingestion', async () => {
  const context = loadTelegramTestContext();
  const { calls, fetchImpl } = createFetchMock({
    fireworksTextContent: 'Hello! How can I help you today?',
  });

  try {
    const result = await context.handleTelegramUpdate(
      makeMessage(2001, 'hello'),
      { fetchImpl, ...overrides },
    );

    assert.equal(result.reason, 'conversational');

    // Should have called sendMessage (after Fireworks)
    const sendCalls = calls.filter((c) => c.url.includes('/sendMessage'));
    assert.equal(sendCalls.length, 1);

    // No ingestion created
    assert.equal(
      context.db.prepare('SELECT COUNT(*) AS count FROM message_ingestions').get().count,
      0,
    );

    const messages = getConversationMessages(context.db);
    assert.deepEqual(messages.map((message) => [message.role, message.content]), [
      ['user', 'hello'],
      ['assistant', 'Hello! How can I help you today?'],
    ]);
    assert.equal(messages[0].surface, 'telegram');
    assert.equal(messages[0].external_key, '555');
  } finally {
    context.teardown();
  }
});

// ---------------------------------------------------------------------------
// Query path (immediate response, no ingestion)
// ---------------------------------------------------------------------------

test('query_data message sends immediate response without ingestion or buttons', async () => {
  const context = loadTelegramTestContext();

  // Seed some tasks
  context.db.prepare("INSERT INTO tasks (content, type, is_completed) VALUES (?, ?, ?)").run('Deploy app', 'focus', 0);
  context.db.prepare("INSERT INTO tasks (content, type, is_completed) VALUES (?, ?, ?)").run('Write docs', 'general', 1);

  const { calls, fetchImpl } = createFetchMock({
    fireworksToolCall: {
      name: 'query_data',
      arguments: { module: 'tasks', period: 'all', filter: '' },
    },
  });

  try {
    const result = await context.handleTelegramUpdate(
      makeMessage(2002, 'what are my tasks?'),
      { fetchImpl, ...overrides },
    );

    assert.equal(result.query, true);
    assert.equal(result.module, 'tasks');

    // Should have called sendMessage
    const sendCalls = calls.filter((c) => c.url.includes('/sendMessage'));
    assert.equal(sendCalls.length, 1);

    // The message should contain task info
    const body = JSON.parse(sendCalls[0].options.body);
    assert.ok(body.text.includes('Tasks'));

    // No ingestion created
    assert.equal(
      context.db.prepare('SELECT COUNT(*) AS count FROM message_ingestions').get().count,
      0,
    );

    const messages = getConversationMessages(context.db);
    assert.deepEqual(messages.map((message) => [message.role, message.content]), [
      ['user', 'what are my tasks?'],
      ['assistant', body.text],
    ]);
    assert.equal(
      context.db.prepare('SELECT COUNT(*) AS count FROM telegram_recent_queries').get().count,
      0,
    );
  } finally {
    context.teardown();
  }
});

test('query_data for finance returns formatted finance summary', async () => {
  const context = loadTelegramTestContext();
  const today = new Date().toISOString().split('T')[0];

  const cat = context.db.prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?)").run('Food', 'expense');
  context.db.prepare("INSERT INTO finance_transactions (category_id, amount, date, note) VALUES (?, ?, ?, ?)").run(cat.lastInsertRowid, 45, today, 'Lunch');

  const { calls, fetchImpl } = createFetchMock({
    fireworksToolCall: {
      name: 'query_data',
      arguments: { module: 'finance', period: 'all', filter: '' },
    },
  });

  try {
    const result = await context.handleTelegramUpdate(
      makeMessage(2003, 'how much did I spend?'),
      { fetchImpl, ...overrides },
    );

    assert.equal(result.query, true);
    assert.equal(result.module, 'finance');

    const sendCalls = calls.filter((c) => c.url.includes('/sendMessage'));
    const body = JSON.parse(sendCalls[0].options.body);
    assert.ok(body.text.includes('Finance'));
    assert.ok(body.text.includes('$45.00'));
  } finally {
    context.teardown();
  }
});

test('query_data reminder question gets a natural answer from workspace context', async () => {
  const context = loadTelegramTestContext();

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(8, 0, 0, 0);

  context.db
    .prepare("INSERT INTO tasks (content, type, due_date, is_completed) VALUES (?, ?, ?, ?)")
    .run('Doctor appointment', 'reminder', tomorrow.toISOString(), 0);

  const { calls, fetchImpl } = createFetchMock({
    fireworksResponses: [
      {
        toolCall: {
          name: 'query_data',
          arguments: { module: 'tasks', period: 'all', filter: 'doctor' },
        },
      },
      {
        toolCall: {
          name: 'answer_query',
          arguments: { reply: 'Tomorrow at 8.' },
        },
      },
    ],
  });

  try {
    const result = await context.handleTelegramUpdate(
      makeMessage(2004, 'when do i go to doctor'),
      { fetchImpl, ...overrides },
    );

    assert.equal(result.query, true);
    assert.equal(result.module, 'tasks');

    const sendCalls = calls.filter((c) => c.url.includes('/sendMessage'));
    assert.equal(sendCalls.length, 1);
    assert.equal(JSON.parse(sendCalls[0].options.body).text, 'Tomorrow at 8.');
    assert.equal(
      context.db.prepare('SELECT COUNT(*) AS count FROM message_ingestions').get().count,
      0,
    );
  } finally {
    context.teardown();
  }
});

test('reminder questions are normalized to task queries even if Fireworks routes them to notes', async () => {
  const context = loadTelegramTestContext();

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(8, 0, 0, 0);

  context.db
    .prepare("INSERT INTO tasks (content, type, due_date, is_completed) VALUES (?, ?, ?, ?)")
    .run('Doctor appointment', 'reminder', tomorrow.toISOString(), 0);

  const { calls, fetchImpl } = createFetchMock({
    fireworksResponses: [
      {
        toolCall: {
          name: 'query_data',
          arguments: { module: 'notes', filter: '' },
        },
      },
      {
        toolCall: {
          name: 'answer_query',
          arguments: { reply: 'Tomorrow at 8.' },
        },
      },
    ],
  });

  try {
    const result = await context.handleTelegramUpdate(
      makeMessage(2005, 'what are my reminders'),
      { fetchImpl, ...overrides },
    );

    assert.equal(result.query, true);
    assert.equal(result.module, 'tasks');

    const fireworksCalls = calls.filter((c) => c.url.includes('api.fireworks.ai'));
    assert.equal(fireworksCalls.length, 2);

    const answerRequest = JSON.parse(fireworksCalls[1].options.body);
    const [, answerContextJson] = answerRequest.messages[1].content.split('\n\n');
    const answerContext = JSON.parse(answerContextJson);

    assert.equal(answerContext.query.module, 'tasks');
    assert.equal(answerContext.query.filter, 'reminder');
    assert.equal(answerContext.query.period, 'all');
    assert.equal(answerContext.data.total, 1);
  } finally {
    context.teardown();
  }
});

test('query_data falls back safely when Fireworks leaks prompt-like answer text', async () => {
  const context = loadTelegramTestContext();

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(8, 0, 0, 0);

  context.db
    .prepare("INSERT INTO tasks (content, type, due_date, is_completed) VALUES (?, ?, ?, ?)")
    .run('Doctor appointment', 'reminder', tomorrow.toISOString(), 0);

  const { calls, fetchImpl } = createFetchMock({
    fireworksResponses: [
      {
        toolCall: {
          name: 'query_data',
          arguments: { module: 'tasks', period: 'all', filter: 'doctor' },
        },
      },
      {
        textContent:
          'The user is asking "when do i go to doctor" and the provided JSON context shows the reminder is tomorrow.',
      },
    ],
  });

  try {
    await context.handleTelegramUpdate(
      makeMessage(2006, 'when do i go to doctor'),
      { fetchImpl, ...overrides },
    );

    const sendCalls = calls.filter((c) => c.url.includes('/sendMessage'));
    assert.equal(sendCalls.length, 1);
    assert.equal(JSON.parse(sendCalls[0].options.body).text, 'Tomorrow at 8:00 AM.');
  } finally {
    context.teardown();
  }
});

test('follow-up question is parsed normally and persisted in the durable thread', async () => {
  const context = loadTelegramTestContext();

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(8, 0, 0, 0);

  context.db
    .prepare("INSERT INTO tasks (content, type, due_date, is_completed) VALUES (?, ?, ?, ?)")
    .run('Doctor appointment', 'reminder', tomorrow.toISOString(), 0);

  const { calls, fetchImpl } = createFetchMock({
    fireworksResponses: [
      {
        toolCall: {
          name: 'query_data',
          arguments: { module: 'tasks', period: 'all', filter: 'doctor' },
        },
      },
      {
        toolCall: {
          name: 'answer_query',
          arguments: { reply: 'Tomorrow at 8.' },
        },
      },
      {
        toolCall: {
          name: 'query_data',
          arguments: { module: 'tasks', period: 'tomorrow', filter: 'doctor' },
        },
      },
      {
        toolCall: {
          name: 'answer_query',
          arguments: { reply: 'Tomorrow.' },
        },
      },
    ],
  });

  try {
    await context.handleTelegramUpdate(
      makeMessage(2007, 'when do i go to doctor'),
      { fetchImpl, ...overrides },
    );

    const followUpResult = await context.handleTelegramUpdate(
      makeMessage(2008, 'what about tomorrow?'),
      { fetchImpl, ...overrides },
    );

    assert.equal(followUpResult.query, true);
    assert.equal(followUpResult.module, 'tasks');

    const sendCalls = calls.filter((c) => c.url.includes('/sendMessage'));
    assert.equal(sendCalls.length, 2);
    assert.equal(JSON.parse(sendCalls[1].options.body).text, 'Tomorrow.');

    const fireworksCalls = calls.filter((c) => c.url.includes('api.fireworks.ai'));
    assert.equal(fireworksCalls.length, 4);

    const messages = getConversationMessages(context.db);
    assert.deepEqual(messages.map((message) => [message.role, message.content]), [
      ['user', 'when do i go to doctor'],
      ['assistant', 'Tomorrow at 8.'],
      ['user', 'what about tomorrow?'],
      ['assistant', 'Tomorrow.'],
    ]);
    assert.equal(
      context.db.prepare('SELECT COUNT(*) AS count FROM telegram_recent_queries').get().count,
      0,
    );
  } finally {
    context.teardown();
  }
});

// ---------------------------------------------------------------------------
// New write tools: workout, expense, meal, task
// ---------------------------------------------------------------------------

test('log_workout creates a pending ingestion with workout action', async () => {
  const context = loadTelegramTestContext();
  const today = new Date().toISOString().split('T')[0];

  const { fetchImpl } = createFetchMock({
    fireworksToolCall: {
      name: 'log_workout',
      arguments: {
        date: today,
        type: 'Running',
        duration_minutes: 30,
        calories_burned: 350,
        steps: 5000,
        note: 'Morning run',
      },
    },
  });

  try {
    const result = await context.handleTelegramUpdate(
      makeMessage(3001, 'I ran 5km in 30 minutes this morning'),
      { fetchImpl, ...overrides },
    );

    assert.equal(result.status, 'pending');
    assert.ok(result.ingestionId);

    const ingestion = context.db.prepare('SELECT * FROM message_ingestions WHERE id = ?').get(result.ingestionId);
    assert.equal(ingestion.status, 'pending');

    const actions = JSON.parse(ingestion.draft_actions_json);
    assert.equal(actions.length, 1);
    assert.equal(actions[0].kind, 'workout');
    assert.equal(actions[0].type, 'Running');
  } finally {
    context.teardown();
  }
});

test('confirm workout ingestion inserts into fitness_workouts', async () => {
  const context = loadTelegramTestContext();
  const today = new Date().toISOString().split('T')[0];

  const { fetchImpl } = createFetchMock({
    fireworksToolCall: {
      name: 'log_workout',
      arguments: {
        date: today,
        type: 'Gym',
        duration_minutes: 60,
        calories_burned: 500,
        steps: 0,
        note: 'Leg day',
      },
    },
  });

  try {
    const pending = await context.handleTelegramUpdate(
      makeMessage(3002, 'did a 60 minute gym session'),
      { fetchImpl, ...overrides },
    );

    const callbackResult = await context.handleTelegramUpdate(
      makeCallback('cb-workout', `ingestion:confirm:${pending.ingestionId}`),
      { fetchImpl, ...overrides },
    );

    assert.equal(callbackResult, 'applied');

    const workout = context.db.prepare('SELECT * FROM fitness_workouts').get();
    assert.ok(workout);
    assert.equal(workout.type, 'Gym');
    assert.equal(workout.duration_minutes, 60);
    assert.equal(workout.calories_burned, 500);
  } finally {
    context.teardown();
  }
});

test('log_expense creates a pending ingestion with expense action', async () => {
  const context = loadTelegramTestContext();
  const today = new Date().toISOString().split('T')[0];

  const { fetchImpl } = createFetchMock({
    fireworksToolCall: {
      name: 'log_expense',
      arguments: {
        amount: 45.50,
        date: today,
        category_name: 'Food',
        category_kind: 'expense',
        note: 'Groceries',
      },
    },
  });

  try {
    const result = await context.handleTelegramUpdate(
      makeMessage(3003, 'spent 45.50 on groceries'),
      { fetchImpl, ...overrides },
    );

    assert.equal(result.status, 'pending');

    const ingestion = context.db.prepare('SELECT * FROM message_ingestions WHERE id = ?').get(result.ingestionId);
    const actions = JSON.parse(ingestion.draft_actions_json);
    assert.equal(actions[0].kind, 'expense');
    assert.equal(actions[0].amount, 45.50);
  } finally {
    context.teardown();
  }
});

test('confirm expense ingestion inserts into finance_transactions with category', async () => {
  const context = loadTelegramTestContext();
  const today = new Date().toISOString().split('T')[0];

  const { fetchImpl } = createFetchMock({
    fireworksToolCall: {
      name: 'log_expense',
      arguments: {
        amount: 100,
        date: today,
        category_name: 'Transport',
        category_kind: 'expense',
        note: 'Uber ride',
      },
    },
  });

  try {
    const pending = await context.handleTelegramUpdate(
      makeMessage(3004, 'spent 100 on uber'),
      { fetchImpl, ...overrides },
    );

    const callbackResult = await context.handleTelegramUpdate(
      makeCallback('cb-expense', `ingestion:confirm:${pending.ingestionId}`),
      { fetchImpl, ...overrides },
    );

    assert.equal(callbackResult, 'applied');

    const txn = context.db.prepare('SELECT * FROM finance_transactions').get();
    assert.ok(txn);
    assert.equal(txn.amount, 100);

    const category = context.db.prepare('SELECT * FROM finance_categories WHERE id = ?').get(txn.category_id);
    assert.equal(category.name, 'Transport');
    assert.equal(category.kind, 'expense');
  } finally {
    context.teardown();
  }
});

test('confirm multi-tool ingestion inserts task and expense in one transaction', async () => {
  const context = loadTelegramTestContext();
  const today = new Date().toISOString().split('T')[0];

  const { fetchImpl } = createFetchMock({
    fireworksToolCalls: [
      {
        name: 'create_task',
        arguments: {
          content: 'Submit reimbursement',
          type: 'focus',
        },
      },
      {
        name: 'log_expense',
        arguments: {
          amount: 18.75,
          date: today,
          category_name: 'Food',
          category_kind: 'expense',
          note: 'Lunch',
        },
      },
    ],
  });

  try {
    const pending = await context.handleTelegramUpdate(
      makeMessage(3013, 'submit reimbursement and log lunch expense'),
      { fetchImpl, ...overrides },
    );

    assert.equal(pending.status, 'pending');

    const ingestion = context.db.prepare('SELECT * FROM message_ingestions WHERE id = ?').get(pending.ingestionId);
    const actions = JSON.parse(ingestion.draft_actions_json);
    assert.equal(actions.length, 2);
    assert.equal(actions[0].kind, 'task');
    assert.equal(actions[1].kind, 'expense');

    const callbackResult = await context.handleTelegramUpdate(
      makeCallback('cb-multi-tool', `ingestion:confirm:${pending.ingestionId}`),
      { fetchImpl, ...overrides },
    );

    const task = context.db.prepare('SELECT * FROM tasks WHERE content = ?').get('Submit reimbursement');
    const transaction = context.db.prepare('SELECT * FROM finance_transactions WHERE amount = ?').get(18.75);

    assert.equal(callbackResult, 'applied');
    assert.ok(task);
    assert.equal(task.type, 'focus');
    assert.ok(transaction);
    assert.equal(transaction.note, 'Lunch');
  } finally {
    context.teardown();
  }
});

test('log_meal creates a pending ingestion with meal action', async () => {
  const context = loadTelegramTestContext();
  const today = new Date().toISOString().split('T')[0];

  const { fetchImpl } = createFetchMock({
    fireworksToolCall: {
      name: 'log_meal',
      arguments: {
        date: today,
        type: 'lunch',
        note: 'Chicken salad',
      },
    },
  });

  try {
    const result = await context.handleTelegramUpdate(
      makeMessage(3005, 'had chicken salad for lunch'),
      { fetchImpl, ...overrides },
    );

    assert.equal(result.status, 'pending');
  } finally {
    context.teardown();
  }
});

test('confirm meal ingestion inserts into meal_plans', async () => {
  const context = loadTelegramTestContext();
  const today = new Date().toISOString().split('T')[0];

  const { fetchImpl } = createFetchMock({
    fireworksToolCall: {
      name: 'log_meal',
      arguments: {
        date: today,
        type: 'dinner',
        note: 'Pasta with pesto',
      },
    },
  });

  try {
    const pending = await context.handleTelegramUpdate(
      makeMessage(3006, 'had pasta with pesto for dinner'),
      { fetchImpl, ...overrides },
    );

    const callbackResult = await context.handleTelegramUpdate(
      makeCallback('cb-meal', `ingestion:confirm:${pending.ingestionId}`),
      { fetchImpl, ...overrides },
    );

    assert.equal(callbackResult, 'applied');

    const meal = context.db.prepare('SELECT * FROM meal_plans').get();
    assert.ok(meal);
    assert.equal(meal.type, 'dinner');
    assert.equal(meal.note, 'Pasta with pesto');
  } finally {
    context.teardown();
  }
});

test('create_task creates a pending ingestion with task action', async () => {
  const context = loadTelegramTestContext();

  const { fetchImpl } = createFetchMock({
    fireworksToolCall: {
      name: 'create_task',
      arguments: {
        content: 'Deploy the new feature',
        type: 'focus',
      },
    },
  });

  try {
    const result = await context.handleTelegramUpdate(
      makeMessage(3007, 'add focus task: deploy the new feature'),
      { fetchImpl, ...overrides },
    );

    assert.equal(result.status, 'pending');

    const ingestion = context.db.prepare('SELECT * FROM message_ingestions WHERE id = ?').get(result.ingestionId);
    const actions = JSON.parse(ingestion.draft_actions_json);
    assert.equal(actions[0].kind, 'task');
    assert.equal(actions[0].type, 'focus');
  } finally {
    context.teardown();
  }
});

test('confirm task ingestion inserts into tasks table', async () => {
  const context = loadTelegramTestContext();

  const { fetchImpl } = createFetchMock({
    fireworksToolCall: {
      name: 'create_task',
      arguments: {
        content: 'Buy groceries',
        type: 'general',
      },
    },
  });

  try {
    const pending = await context.handleTelegramUpdate(
      makeMessage(3008, 'add task: buy groceries'),
      { fetchImpl, ...overrides },
    );

    const callbackResult = await context.handleTelegramUpdate(
      makeCallback('cb-task', `ingestion:confirm:${pending.ingestionId}`),
      { fetchImpl, ...overrides },
    );

    assert.equal(callbackResult, 'applied');

    const task = context.db.prepare("SELECT * FROM tasks WHERE type = 'general'").get();
    assert.ok(task);
    assert.equal(task.content, 'Buy groceries');
    assert.equal(task.is_completed, 0);
  } finally {
    context.teardown();
  }
});

// ---------------------------------------------------------------------------
// Non-text messages
// ---------------------------------------------------------------------------

test('non-text messages get a text-only reply', async () => {
  const context = loadTelegramTestContext();
  const { calls, fetchImpl } = createFetchMock({});

  try {
    const result = await context.handleTelegramUpdate(
      {
        message: {
          message_id: 4001,
          from: { id: 12345 },
          chat: { id: 555 },
          // no text field — e.g. a photo
        },
      },
      { fetchImpl, ...overrides },
    );

    assert.equal(result.reason, 'non_text');

    const sendCalls = calls.filter((c) => c.url.includes('/sendMessage'));
    assert.equal(sendCalls.length, 1);
  } finally {
    context.teardown();
  }
});
