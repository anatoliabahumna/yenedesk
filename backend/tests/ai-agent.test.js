const test = require('node:test');
const assert = require('node:assert/strict');
const { createTestApp } = require('./helpers/test-app');

function toolCall(name, args) {
  return {
    name,
    arguments: JSON.stringify(args),
  };
}

function createChatStub(responses) {
  const calls = [];
  const queue = [...responses];
  const chatComplete = async (request, options) => {
    calls.push({ request, options });
    return queue.shift() || { content: '', toolCalls: [] };
  };
  return { calls, chatComplete };
}

const IMAGE_ATTACHMENT = {
  type: 'image',
  mime: 'image/jpeg',
  data: Buffer.from([1, 2, 3]),
};

test('runAgent returns a terminal answer_query reply', async () => {
  const context = createTestApp();
  try {
    const { getOrCreateConversation } = require('../lib/ai/conversations');
    const { runAgent } = require('../lib/ai/agent');
    const conversation = getOrCreateConversation({ surface: 'telegram', externalKey: 'chat-1' });
    const chat = createChatStub([
      { content: null, toolCalls: [toolCall('answer_query', { reply: 'Hello from the agent.' })] },
    ]);

    const result = await runAgent({
      surface: 'telegram',
      conversationId: conversation.id,
      input: 'hello',
      options: { chatComplete: chat.chatComplete, requestId: 'agent-answer' },
    });

    assert.equal(result.reply, 'Hello from the agent.');
    assert.deepEqual(result.calls.map((call) => call.tool_calls), [['answer_query']]);
    assert.equal(chat.calls[0].options.callPurpose, 'parse');
    assert.equal(
      chat.calls[0].request.tools.some((tool) => tool.function.name === 'answer_query'),
      true,
    );
  } finally {
    context.cleanup();
  }
});

test('runAgent passes normalized attachments to the first model step', async () => {
  const context = createTestApp();
  try {
    const { getOrCreateConversation } = require('../lib/ai/conversations');
    const { runAgent } = require('../lib/ai/agent');
    const conversation = getOrCreateConversation({ surface: 'telegram', externalKey: 'chat-vision' });
    const chat = createChatStub([
      { content: 'A receipt photo.', toolCalls: [] },
    ]);

    const result = await runAgent({
      surface: 'telegram',
      conversationId: conversation.id,
      input: { text: 'what is this?', attachments: [IMAGE_ATTACHMENT] },
      options: { chatComplete: chat.chatComplete, requestId: 'agent-vision' },
    });

    assert.equal(result.reply, 'A receipt photo.');
    assert.deepEqual(chat.calls[0].request.attachments, [IMAGE_ATTACHMENT]);
  } finally {
    context.cleanup();
  }
});

test('runAgent sends active module scope in the provider system prompt', async () => {
  const context = createTestApp();
  try {
    const { getOrCreateConversation } = require('../lib/ai/conversations');
    const { runAgent } = require('../lib/ai/agent');
    const conversation = getOrCreateConversation({ surface: 'web', externalKey: 'scope-test' });
    const chat = createChatStub([
      { content: 'Scoped answer.', toolCalls: [] },
    ]);

    const result = await runAgent({
      surface: 'web',
      conversationId: conversation.id,
      input: 'what is here?',
      options: {
        chatComplete: chat.chatComplete,
        requestId: 'agent-scope',
        scope: { module: 'tasks', route: '/tasks' },
      },
    });

    assert.equal(result.reply, 'Scoped answer.');
    assert.equal(chat.calls[0].request.system.includes('[Active module: tasks] [Current route: /tasks]'), true);
    assert.equal(chat.calls[0].request.messages.some((message) => message.role === 'system'), false);
  } finally {
    context.cleanup();
  }
});

test('runAgent retries clear capture statements once with required tool use', async () => {
  const context = createTestApp();
  try {
    const { getOrCreateConversation } = require('../lib/ai/conversations');
    const { runAgent } = require('../lib/ai/agent');
    const conversation = getOrCreateConversation({ surface: 'telegram', externalKey: 'chat-retry' });
    const chat = createChatStub([
      { content: 'Sure, I can do that.', toolCalls: [] },
      { content: null, toolCalls: [toolCall('create_task', { content: 'Buy milk', type: 'general' })] },
    ]);

    const result = await runAgent({
      surface: 'telegram',
      conversationId: conversation.id,
      input: 'add task: buy milk',
      options: {
        chatComplete: chat.chatComplete,
        providerMessageId: 'retry-message',
        requestId: 'agent-required-retry',
      },
    });

    assert.equal(chat.calls.length, 2);
    assert.equal(chat.calls[0].request.toolChoice, 'auto');
    assert.equal(chat.calls[1].request.toolChoice, 'required');
    assert.deepEqual(result.calls.map((call) => call.tool_calls), [[], ['create_task']]);
    assert.equal(result.ingestionId > 0, true);
  } finally {
    context.cleanup();
  }
});

test('runAgent executes query_data then answers with query result context', async () => {
  const context = createTestApp();
  try {
    const { getOrCreateConversation } = require('../lib/ai/conversations');
    const { runAgent } = require('../lib/ai/agent');
    const conversation = getOrCreateConversation({ surface: 'web', externalKey: 'device-1' });
    context.db
      .prepare("INSERT INTO tasks (content, type, due_date, is_completed) VALUES (?, ?, ?, ?)")
      .run('Send the report', 'focus', '2026-05-15', 0);

    const chat = createChatStub([
      { content: null, toolCalls: [toolCall('query_data', { module: 'tasks', period: 'today', filter: 'report' })] },
      { content: null, toolCalls: [toolCall('answer_query', { reply: 'Send the report is due today.' })] },
    ]);

    const result = await runAgent({
      surface: 'web',
      conversationId: conversation.id,
      input: { text: 'what is due today?', today: '2026-05-15', tz: 'UTC' },
      options: { chatComplete: chat.chatComplete, requestId: 'agent-query' },
    });

    assert.equal(result.reply, 'Send the report is due today.');
    assert.deepEqual(result.calls.map((call) => call.tool_calls), [['query_data'], ['answer_query']]);
    assert.equal(chat.calls.length, 2);
    assert.ok(chat.calls[1].request.messages.at(-1).content.includes('Send the report'));
  } finally {
    context.cleanup();
  }
});

test('runAgent stages multiple mutation tool calls into one ingestion', async () => {
  const context = createTestApp();
  try {
    const { getOrCreateConversation } = require('../lib/ai/conversations');
    const { runAgent } = require('../lib/ai/agent');
    const conversation = getOrCreateConversation({ surface: 'telegram', externalKey: 'chat-2' });
    const chat = createChatStub([
      {
        content: null,
        toolCalls: [
          toolCall('create_task', { content: 'Submit reimbursement', type: 'focus' }),
          toolCall('log_expense', {
            amount: 18.75,
            date: '2026-05-15',
            category_name: 'Food',
            category_kind: 'expense',
            note: 'Lunch',
          }),
        ],
      },
    ]);

    const result = await runAgent({
      surface: 'telegram',
      conversationId: conversation.id,
      input: 'submit reimbursement and log lunch',
      options: {
        chatComplete: chat.chatComplete,
        providerUserId: '12345',
        providerChatId: '555',
        providerMessageId: '9001',
        requestId: 'agent-mutation',
      },
    });

    const ingestion = context.db
      .prepare('SELECT * FROM message_ingestions WHERE id = ?')
      .get(result.ingestionId);
    const actions = JSON.parse(ingestion.draft_actions_json);

    assert.equal(result.reply, 'Preview ready for 2 items.');
    assert.equal(ingestion.status, 'pending');
    assert.equal(ingestion.provider, 'telegram');
    assert.deepEqual(actions.map((action) => action.kind), ['task', 'expense']);
    assert.equal(actions[0].content, 'Submit reimbursement');
    assert.equal(actions[1].amount, 18.75);
  } finally {
    context.cleanup();
  }
});

test('runAgent resolves edit and delete tool matches before staging actions', async () => {
  const context = createTestApp();
  try {
    const { getOrCreateConversation } = require('../lib/ai/conversations');
    const { runAgent } = require('../lib/ai/agent');
    const conversation = getOrCreateConversation({ surface: 'telegram', externalKey: 'chat-edits' });
    const task = context.db
      .prepare("INSERT INTO tasks (content, type, due_date, is_completed) VALUES (?, ?, ?, ?)")
      .run('Send draft report', 'general', '2026-05-14', 0);
    const category = context.db
      .prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?)")
      .run('Food', 'expense');
    const transaction = context.db
      .prepare("INSERT INTO finance_transactions (category_id, amount, date, note) VALUES (?, ?, ?, ?)")
      .run(category.lastInsertRowid, 12.5, '2026-05-14', 'lunch');

    const chat = createChatStub([
      {
        content: null,
        toolCalls: [
          toolCall('edit_task', {
            match: { content_contains: 'draft report', recent_within_days: 7 },
            content: 'Send final report',
          }),
          toolCall('delete_finance_transaction', {
            match: { content_contains: 'lunch', date: '2026-05-14' },
          }),
        ],
      },
    ]);

    const result = await runAgent({
      surface: 'telegram',
      conversationId: conversation.id,
      input: { text: 'fix report and remove lunch', today: '2026-05-15', tz: 'UTC' },
      options: {
        chatComplete: chat.chatComplete,
        providerUserId: '12345',
        providerChatId: '555',
        providerMessageId: '9002',
        requestId: 'agent-edits',
      },
    });

    const ingestion = context.db
      .prepare('SELECT * FROM message_ingestions WHERE id = ?')
      .get(result.ingestionId);
    const actions = JSON.parse(ingestion.draft_actions_json);

    assert.equal(result.reply, 'Preview ready for 2 items.');
    assert.deepEqual(actions.map((action) => action.kind), ['edit_task', 'delete_finance_transaction']);
    assert.equal(actions[0].target_id, task.lastInsertRowid);
    assert.equal(actions[0].content, 'Send final report');
    assert.equal(actions[1].target_id, transaction.lastInsertRowid);
  } finally {
    context.cleanup();
  }
});

test('runAgent stops after the bounded loop limit', async () => {
  const context = createTestApp();
  try {
    const { getOrCreateConversation } = require('../lib/ai/conversations');
    const { runAgent } = require('../lib/ai/agent');
    const conversation = getOrCreateConversation({ surface: 'web', externalKey: 'device-2' });
    const chat = createChatStub(Array.from({ length: 5 }, () => ({
      content: null,
      toolCalls: [toolCall('query_data', { module: 'tasks', period: 'all', filter: '' })],
    })));

    const result = await runAgent({
      surface: 'web',
      conversationId: conversation.id,
      input: { text: 'loop forever', today: '2026-05-15', tz: 'UTC' },
      options: { chatComplete: chat.chatComplete, requestId: 'agent-bound' },
    });

    assert.equal(chat.calls.length, 4);
    assert.equal(result.calls.length, 4);
    assert.match(result.reply, /could not complete/i);
  } finally {
    context.cleanup();
  }
});
