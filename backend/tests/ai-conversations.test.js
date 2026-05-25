const test = require('node:test');
const assert = require('node:assert/strict');
const { createTestApp } = require('./helpers/test-app');

test('getOrCreateConversation reuses rows by surface and external key', () => {
  const context = createTestApp();
  try {
    const conversations = require('../lib/ai/conversations');

    const first = conversations.getOrCreateConversation({
      surface: 'telegram',
      externalKey: 'chat-123',
    });
    const second = conversations.getOrCreateConversation({
      surface: 'telegram',
      externalKey: 'chat-123',
    });
    const third = conversations.getOrCreateConversation({
      surface: 'web',
      externalKey: 'chat-123',
    });

    assert.equal(second.id, first.id);
    assert.notEqual(third.id, first.id);
  } finally {
    context.cleanup();
  }
});

test('appendMessage serializes tool fields and loadThread returns oldest first', () => {
  const context = createTestApp();
  try {
    const conversations = require('../lib/ai/conversations');
    const conversation = conversations.getOrCreateConversation({
      surface: 'telegram',
      externalKey: 'chat-456',
    });

    conversations.appendMessage(conversation.id, {
      role: 'user',
      content: 'What are my reminders?',
      prompt_tokens: 4,
    });
    conversations.appendMessage(conversation.id, {
      role: 'assistant',
      content: null,
      tool_calls_json: [{ name: 'query_data', arguments: { module: 'tasks' } }],
      completion_tokens: 8,
    });
    conversations.appendMessage(conversation.id, {
      role: 'tool',
      tool_name: 'query_data',
      tool_result_json: { total: 1, items: [{ content: 'Doctor appointment' }] },
    });

    const thread = conversations.loadThread(conversation.id, { tokenBudget: 1000, maxTurns: 10 });

    assert.deepEqual(thread.map((message) => message.role), ['user', 'assistant', 'tool']);
    assert.equal(JSON.parse(thread[1].tool_calls_json)[0].name, 'query_data');
    assert.equal(JSON.parse(thread[2].tool_result_json).items[0].content, 'Doctor appointment');
  } finally {
    context.cleanup();
  }
});

test('loadThread truncates by token budget while keeping newest turns', () => {
  const context = createTestApp();
  try {
    const conversations = require('../lib/ai/conversations');
    const conversation = conversations.getOrCreateConversation({
      surface: 'web',
      externalKey: 'session-789',
    });

    for (let i = 1; i <= 5; i += 1) {
      conversations.appendMessage(conversation.id, {
        role: i % 2 === 0 ? 'assistant' : 'user',
        content: `message-${i}`,
        prompt_tokens: 30,
      });
    }

    const thread = conversations.loadThread(conversation.id, { tokenBudget: 60, maxTurns: 10 });

    assert.deepEqual(thread.map((message) => message.content), ['message-4', 'message-5']);
  } finally {
    context.cleanup();
  }
});

test('loadThread returns an empty thread when a conversation has no messages', () => {
  const context = createTestApp();
  try {
    const conversations = require('../lib/ai/conversations');
    const conversation = conversations.getOrCreateConversation({
      surface: 'telegram',
      externalKey: 'empty-chat-1',
    });

    const thread = conversations.loadThread(conversation.id, { tokenBudget: 1000, maxTurns: 10 });

    assert.deepEqual(thread, []);
  } finally {
    context.cleanup();
  }
});

test('listConversations, getMessages, createConversation, and renameConversation work as expected', () => {
  const context = createTestApp();
  try {
    const conversations = require('../lib/ai/conversations');

    // Create conversations
    const baseKey = 'device:test-uuid';
    const c1 = conversations.getOrCreateConversation({ surface: 'web', externalKey: baseKey });
    const c2 = conversations.createConversation({ surface: 'web', externalKey: `${baseKey}-conv-1`, title: 'Finance Chat' });
    const c3 = conversations.createConversation({ surface: 'web', externalKey: `${baseKey}-conv-2`, title: 'Tasks Chat' });
    assert.equal(c1.external_key, baseKey);

    // listConversations should return all 3 since they match the baseKey or start with it
    const list = conversations.listConversations({ surface: 'web', externalKeyPrefix: baseKey });
    assert.equal(list.length, 3);
    assert.equal(list[0].id, c3.id); // Ordered DESC by updated_at / creation
    assert.equal(list[1].title, 'Finance Chat');

    // Add messages to c2
    conversations.appendMessage(c2.id, { role: 'user', content: 'hello' });
    conversations.appendMessage(c2.id, { role: 'assistant', content: 'hi' });

    // getMessages should return messages in ASC order
    const msgs = conversations.getMessages({ conversationId: c2.id });
    assert.equal(msgs.length, 2);
    assert.equal(msgs[0].role, 'user');
    assert.equal(msgs[0].content, 'hello');
    assert.equal(msgs[1].role, 'assistant');
    assert.equal(msgs[1].content, 'hi');

    // renameConversation should update title
    const renamed = conversations.renameConversation({ id: c2.id, title: 'Renamed Finance' });
    assert.equal(renamed.title, 'Renamed Finance');
  } finally {
    context.cleanup();
  }
});
