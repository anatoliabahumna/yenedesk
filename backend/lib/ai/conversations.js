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
  ingestion_id,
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
        completion_tokens,
        ingestion_id
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      numericOrNull(message.ingestion_id ?? message.ingestionId),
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

function listConversations({ surface = 'system', externalKeyPrefix, limit = 25, offset = 0 } = {}) {
  const normalizedSurface = String(surface || 'system');
  const limitNum = Math.max(1, Number.isInteger(limit) ? limit : 25);
  const offsetNum = Math.max(0, Number.isInteger(offset) ? offset : 0);

  const query = `
    SELECT 
      c.id,
      c.surface,
      c.external_key,
      c.title,
      c.created_at,
      c.updated_at,
      (SELECT COUNT(*) FROM ai_messages m WHERE m.conversation_id = c.id) as message_count,
      (
        SELECT m.content 
        FROM ai_messages m 
        WHERE m.conversation_id = c.id AND m.role = 'user' AND m.content IS NOT NULL AND m.content != ''
        ORDER BY m.id DESC 
        LIMIT 1
      ) as last_user_message
    FROM ai_conversations c
    WHERE c.surface = ? 
      AND (
        c.external_key = ? 
        OR substr(c.external_key, 1, length(?) + 1) = ? || '-'
      )
    ORDER BY c.updated_at DESC, c.id DESC
    LIMIT ? OFFSET ?
  `;
  
  return db.prepare(query).all(
    normalizedSurface,
    externalKeyPrefix,
    externalKeyPrefix,
    externalKeyPrefix,
    limitNum,
    offsetNum
  );
}

function getMessages({ conversationId, before, limit = 50 } = {}) {
  const limitNum = Math.max(1, Number.isInteger(limit) ? limit : 50);
  let query = `
    SELECT 
      m.id,
      m.conversation_id,
      m.role,
      m.content,
      m.tool_calls_json,
      m.tool_name,
      m.tool_result_json,
      m.prompt_tokens,
      m.completion_tokens,
      m.ingestion_id,
      m.created_at,
      i.draft_actions_json
    FROM ai_messages m
    LEFT JOIN message_ingestions i ON m.ingestion_id = i.id
    WHERE m.conversation_id = ?
  `;
  const params = [conversationId];

  if (before) {
    query += ` AND m.id < ?`;
    params.push(Number(before));
  }

  query += ` ORDER BY m.id DESC LIMIT ?`;
  params.push(limitNum);

  const messages = db.prepare(query).all(...params);
  return messages.map((msg) => {
    let draftActions = [];
    if (msg.draft_actions_json) {
      try {
        draftActions = JSON.parse(msg.draft_actions_json);
      } catch (e) {
        console.error('Error parsing draft_actions_json:', e);
      }
    }
    return {
      ...msg,
      draftActions,
    };
  }).reverse();
}

function createConversation({ surface = 'system', externalKey, title = null } = {}) {
  const normalizedSurface = String(surface || 'system');
  const normalizedExternalKey = normalizeExternalKey(externalKey);

  const inserted = db
    .prepare('INSERT INTO ai_conversations (surface, external_key, title) VALUES (?, ?, ?)')
    .run(normalizedSurface, normalizedExternalKey, title);

  return getConversation(inserted.lastInsertRowid);
}

function renameConversation({ id, title }) {
  db.prepare('UPDATE ai_conversations SET title = ?, updated_at = datetime(\'now\') WHERE id = ?').run(title, id);
  return getConversation(id);
}

function deleteConversation(id) {
  const transaction = db.transaction((conversationId) => {
    db.prepare('DELETE FROM ai_messages WHERE conversation_id = ?').run(conversationId);
    return db.prepare('DELETE FROM ai_conversations WHERE id = ?').run(conversationId);
  });
  return transaction(id);
}

module.exports = {
  getConversation,
  getOrCreateConversation,
  appendMessage,
  loadThread,
  listConversations,
  getMessages,
  createConversation,
  renameConversation,
  deleteConversation,
};
