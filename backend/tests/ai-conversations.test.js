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

test('loadThread falls back to telegram_recent_queries for empty telegram conversations', () => {
  const context = createTestApp();
  try {
    const conversations = require('../lib/ai/conversations');
    const db = require('../database');

    db.prepare(
      `INSERT INTO telegram_recent_queries (chat_id, question, query_json, data_json, answer, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      'legacy-chat-1',
      'What reminders do I have?',
      JSON.stringify({ module: 'tasks' }),
      JSON.stringify({ items: [] }),
      'You do not have any reminders.',
      '2026-05-15 10:00:00',
    );

    const conversation = conversations.getOrCreateConversation({
      surface: 'telegram',
      externalKey: 'legacy-chat-1',
    });

    const thread = conversations.loadThread(conversation.id, { tokenBudget: 1000, maxTurns: 10 });

    assert.deepEqual(thread.map((message) => message.role), ['user', 'assistant']);
    assert.deepEqual(thread.map((message) => message.content), [
      'What reminders do I have?',
      'You do not have any reminders.',
    ]);
  } finally {
    context.cleanup();
  }
});
