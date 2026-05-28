const express = require('express');
const rateLimit = require('express-rate-limit');
const crypto = require('crypto');
const db = require('../database');
const { asyncRoute, createHttpError } = require('../lib/http-errors');
const {
  appendMessage,
  getOrCreateConversation,
  listConversations,
  getMessages,
  createConversation,
  renameConversation,
  getConversation,
  deleteConversation,
} = require('../lib/ai/conversations');
const { getBaseExternalKey } = require('../lib/ai/external-key');
const { chatComplete: defaultChatComplete } = require('../lib/ai/client');
const { assertAIConfig } = require('../lib/ai/config');
const { runAgent } = require('../lib/ai/agent');
const { getUserAIConfig } = require('../lib/user-secrets');
const { validate } = require('../validators/middleware');
const { askQuestionSchema } = require('../validators/dashboard');
const {
  aiCallsQuerySchema,
  listConversationsQuerySchema,
  messagePaginationSchema,
  createConversationBodySchema,
  renameConversationSchema,
  conversationIdParamSchema,
} = require('../validators/ai');

const router = express.Router();

const askLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 60,
  message: { error: 'Too many AI requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

function hasAgentTool(result, name) {
  return (result.calls || []).some((call) => (call.tool_calls || []).includes(name));
}

function responsePayload(result) {
  return {
    mode: result.ingestionId ? 'action' : hasAgentTool(result, 'query_data') ? 'query' : 'assistant',
    reply: result.reply || 'I could not complete that request.',
    ingestionId: result.ingestionId,
    draftActions: result.draftActions,
  };
}

function rememberToolCall(toolCallMap, toolCall) {
  if (!toolCall) return;

  const key = toolCall.index ?? toolCall.id ?? `tool_${toolCallMap.size}`;
  const current = toolCallMap.get(key) || {
    id: toolCall.id ?? null,
    index: toolCall.index ?? null,
    name: null,
    arguments: '',
  };

  toolCallMap.set(key, {
    id: toolCall.id ?? current.id,
    index: toolCall.index ?? current.index,
    name: toolCall.name || current.name,
    arguments: `${current.arguments || ''}${toolCall.arguments || ''}`,
  });
}

function writeSseEvent(res, eventName, payload) {
  res.write(`event: ${eventName}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
  if (typeof res.flush === 'function') res.flush();
}

function createStreamingChatComplete(writeEvent) {
  return async (request, options) => {
    const stream = await defaultChatComplete({ ...request, stream: true }, options);
    const contentParts = [];
    const toolCallMap = new Map();

    for await (const event of stream) {
      if (typeof event.delta === 'string') {
        contentParts.push(event.delta);
        writeEvent('token', { delta: event.delta });
      }

      if (event.tool_call) {
        rememberToolCall(toolCallMap, event.tool_call);
        writeEvent('tool_call', { tool_call: event.tool_call });
      }
    }

    return {
      content: contentParts.join('') || null,
      toolCalls: Array.from(toolCallMap.values()),
    };
  };
}

function isOwnedWebConversation(conversation, baseKey) {
  return Boolean(
    conversation
      && conversation.surface === 'web'
      && conversation.external_key
      && (conversation.external_key === baseKey || conversation.external_key.startsWith(`${baseKey}-`))
  );
}

function getOwnedWebConversation(req, id) {
  const conversation = getConversation(id);
  if (!isOwnedWebConversation(conversation, getBaseExternalKey(req))) return null;
  return conversation;
}

function getAskConversation(req) {
  const headerId = req.get('X-YeneDesk-Conversation-Id');
  if (headerId && headerId.trim()) {
    const selectedId = Number(headerId.trim());
    if (!Number.isInteger(selectedId) || selectedId <= 0) return null;
    return getOwnedWebConversation(req, selectedId);
  }

  return getOrCreateConversation({
    surface: 'web',
    externalKey: getBaseExternalKey(req),
  });
}

function ephemeralContextMessage(contextRef) {
  if (!contextRef) return null;
  return {
    role: 'user',
    content: `Context for this turn only: ${JSON.stringify(contextRef)}`,
  };
}

async function runAsk(req, { stream = false, writeEvent, conversation: selectedConversation } = {}) {
  const question = req.body.question;
  const scope = req.body.scope;
  const contextRef = req.body.contextRef;
  const conversation = selectedConversation || getAskConversation(req);
  if (!conversation) {
    throw createHttpError(404, 'Conversation not found');
  }
  const aiConfig = getUserAIConfig(req.userId || req.user?.id || 'legacy_owner') || assertAIConfig();

  const result = await runAgent({
    surface: 'web',
    conversationId: conversation.id,
    input: { text: question },
    options: {
      requestId: `web:${conversation.id}:${Date.now()}`,
      chatComplete: stream ? createStreamingChatComplete(writeEvent) : undefined,
      config: aiConfig,
      scope,
      contextRef,
      ephemeralMessages: [ephemeralContextMessage(contextRef)].filter(Boolean),
    },
  });
  const payload = responsePayload(result);

  appendMessage(conversation.id, {
    role: 'user',
    content: question,
  });

  appendMessage(conversation.id, {
    role: 'assistant',
    content: payload.reply,
    ingestion_id: payload.ingestionId,
  });

  return payload;
}

function wantsEventStream(req) {
  return String(req.get('accept') || '').split(',').some((value) => value.trim().startsWith('text/event-stream'));
}

function serializeAiCall(row) {
  return {
    id: row.id,
    requestId: row.request_id,
    surface: row.surface,
    purpose: row.call_purpose,
    provider: row.provider,
    adapter: row.adapter,
    model: row.model,
    promptTokens: row.prompt_tokens,
    completionTokens: row.completion_tokens,
    cacheReadTokens: row.cache_read_tokens,
    cacheWriteTokens: row.cache_write_tokens,
    costUsd: row.cost_usd,
    durationMs: row.duration_ms,
    statusCode: row.status_code,
    retryCount: row.retry_count,
    finishReason: row.finish_reason,
    toolCallsCount: row.tool_calls_count,
    errorMessage: row.error_message,
    createdAt: row.created_at,
  };
}

function listAiCalls(filters) {
  const where = [];
  const params = [];

  if (filters.since) {
    where.push('datetime(created_at) >= datetime(?)');
    params.push(filters.since);
  }

  if (filters.until) {
    where.push('datetime(created_at) <= datetime(?)');
    params.push(filters.until);
  }

  if (filters.purpose) {
    where.push('call_purpose = ?');
    params.push(filters.purpose);
  }

  if (filters.provider) {
    where.push('provider = ?');
    params.push(filters.provider);
  }

  params.push(filters.limit);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  return db
    .prepare(
      `SELECT *
       FROM ai_calls
       ${whereSql}
       ORDER BY datetime(created_at) DESC, id DESC
       LIMIT ?`,
    )
    .all(...params);
}

router.get('/calls', validate(aiCallsQuerySchema), asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const calls = listAiCalls(req.query).map(serializeAiCall);
  res.json({ calls });
}));

router.post('/ask', askLimiter, validate(askQuestionSchema), asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store');

  if (!wantsEventStream(req)) {
    return res.json(await runAsk(req));
  }

  const conversation = getAskConversation(req);
  if (!conversation) {
    throw createHttpError(404, 'Conversation not found');
  }

  res.status(200);
  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, no-transform',
    Connection: 'keep-alive',
  });
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  try {
    const payload = await runAsk(req, {
      stream: true,
      conversation,
      writeEvent: (eventName, eventPayload) => writeSseEvent(res, eventName, eventPayload),
    });
    writeSseEvent(res, 'done', payload);
  } catch (error) {
    writeSseEvent(res, 'error', {
      error: error.expose ? error.message : 'AI request failed',
      upstreamStatus: Number.isInteger(error.upstreamStatus) ? error.upstreamStatus : undefined,
    });
  }
  return res.end();
}));

router.get('/conversations', validate(listConversationsQuerySchema), asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const baseKey = getBaseExternalKey(req);
  const conversations = listConversations({
    surface: 'web',
    externalKeyPrefix: baseKey,
    limit: req.query.limit,
    offset: req.query.offset,
  });
  res.json({ conversations });
}));

router.get('/conversations/:id/messages', validate(messagePaginationSchema), asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const conversationId = req.params.id;
  const conversation = getOwnedWebConversation(req, conversationId);
  if (!conversation) {
    return res.status(404).json({ error: 'Conversation not found' });
  }
  const messages = getMessages({
    conversationId,
    before: req.query.before,
    limit: req.query.limit,
  }).filter((msg) => !(msg.role === 'user' && msg.content && msg.content.startsWith('Tool result for context:')));
  res.json({ messages });
}));

router.post('/conversations', validate(createConversationBodySchema), asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const baseKey = getBaseExternalKey(req);
  const subConvUuid = crypto.randomUUID();
  const externalKey = `${baseKey}-${subConvUuid}`;
  const title = req.body.title || null;
  const conversation = createConversation({
    surface: 'web',
    externalKey,
    title,
  });
  res.json({ conversation });
}));

router.patch('/conversations/:id', validate(renameConversationSchema), asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const conversationId = req.params.id;
  const conversation = getOwnedWebConversation(req, conversationId);
  if (!conversation) {
    return res.status(404).json({ error: 'Conversation not found' });
  }
  const updated = renameConversation({ id: conversationId, title: req.body.title });
  res.json({ conversation: updated });
}));

router.delete('/conversations/:id', validate(conversationIdParamSchema), asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const conversationId = req.params.id;
  const conversation = getOwnedWebConversation(req, conversationId);
  if (!conversation) {
    return res.status(404).json({ error: 'Conversation not found' });
  }
  deleteConversation(conversationId);
  res.status(204).end();
}));

module.exports = router;
