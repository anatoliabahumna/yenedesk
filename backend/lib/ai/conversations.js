const db = require('../../database');

const MESSAGE_COLUMNS = `
  id,
  conversation_id,
  role,
  content,
  tool_calls_json,
  tool_name,
  tool_result_json,
  prompt_tokens,
  completion_tokens,
  created_at
`;

function normalizeExternalKey(externalKey) {
  if (externalKey === undefined || externalKey === null || externalKey === '') return null;
  return String(externalKey);
}

function getConversation(id) {
  return db.prepare('SELECT * FROM ai_conversations WHERE id = ?').get(id);
}

function getOrCreateConversation({ surface = 'system', externalKey = null } = {}) {
  const normalizedSurface = String(surface || 'system');
  const normalizedExternalKey = normalizeExternalKey(externalKey);

  if (normalizedExternalKey !== null) {
    const existing = db
      .prepare('SELECT * FROM ai_conversations WHERE surface = ? AND external_key = ?')
      .get(normalizedSurface, normalizedExternalKey);
    if (existing) return existing;
  }

  const inserted = db
    .prepare('INSERT INTO ai_conversations (surface, external_key) VALUES (?, ?)')
    .run(normalizedSurface, normalizedExternalKey);

  return getConversation(inserted.lastInsertRowid);
}

function jsonOrNull(value) {
  if (value === undefined || value === null) return null;
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function numericOrNull(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function appendMessage(conversationId, message = {}) {
  const result = db
    .prepare(`
      INSERT INTO ai_messages (
        conversation_id,
        role,
        content,
        tool_calls_json,
        tool_name,
        tool_result_json,
        prompt_tokens,
        completion_tokens
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      conversationId,
      message.role,
      message.content ?? null,
      jsonOrNull(message.tool_calls_json),
      message.tool_name ?? null,
      jsonOrNull(message.tool_result_json),
      numericOrNull(message.prompt_tokens),
      numericOrNull(message.completion_tokens),
    );

  db.prepare("UPDATE ai_conversations SET updated_at = datetime('now') WHERE id = ?").run(conversationId);

  return db.prepare(`SELECT ${MESSAGE_COLUMNS} FROM ai_messages WHERE id = ?`).get(result.lastInsertRowid);
}

function estimateTokens(message) {
  const explicitTokens = numericOrNull(message.prompt_tokens) || 0;
  const completionTokens = numericOrNull(message.completion_tokens) || 0;
  const totalExplicit = explicitTokens + completionTokens;
  if (totalExplicit > 0) return totalExplicit;

  const text = [
    message.content,
    message.tool_calls_json,
    message.tool_result_json,
  ].filter(Boolean).join(' ');
  return Math.max(1, Math.ceil(text.length / 4));
}

function loadThread(conversationId, { tokenBudget = 4000, maxTurns = 12 } = {}) {
  const limit = Math.max(1, Number.isInteger(maxTurns) ? maxTurns : 12);
  const budget = Math.max(1, Number.isFinite(Number(tokenBudget)) ? Number(tokenBudget) : 4000);
  const newestFirst = db
    .prepare(`
      SELECT ${MESSAGE_COLUMNS}
      FROM ai_messages
      WHERE conversation_id = ?
      ORDER BY id DESC
      LIMIT ?
    `)
    .all(conversationId, limit);

  if (newestFirst.length === 0) {
    return loadLegacyTelegramThread(conversationId);
  }

  const selected = [];
  let usedTokens = 0;
  for (const message of newestFirst) {
    const messageTokens = estimateTokens(message);
    if (selected.length > 0 && usedTokens + messageTokens > budget) break;
    selected.push(message);
    usedTokens += messageTokens;
  }

  return selected.reverse();
}

function loadLegacyTelegramThread(conversationId) {
  const conversation = getConversation(conversationId);
  if (!conversation || conversation.surface !== 'telegram' || !conversation.external_key) return [];

  const row = db
    .prepare(
      `SELECT question, answer, updated_at
       FROM telegram_recent_queries
       WHERE chat_id = ?`,
    )
    .get(conversation.external_key);
  if (!row) return [];

  // TEMP T-A303: remove after MA10 migrates telegram_recent_queries into ai_messages.
  return [
    {
      id: null,
      conversation_id: conversationId,
      role: 'user',
      content: row.question,
      tool_calls_json: null,
      tool_name: null,
      tool_result_json: null,
      prompt_tokens: null,
      completion_tokens: null,
      created_at: row.updated_at,
    },
    {
      id: null,
      conversation_id: conversationId,
      role: 'assistant',
      content: row.answer,
      tool_calls_json: null,
      tool_name: null,
      tool_result_json: null,
      prompt_tokens: null,
      completion_tokens: null,
      created_at: row.updated_at,
    },
  ];
}

module.exports = {
  getOrCreateConversation,
  appendMessage,
  loadThread,
};
