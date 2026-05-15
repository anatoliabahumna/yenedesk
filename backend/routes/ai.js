const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../database');
const { asyncRoute } = require('../lib/http-errors');
const {
  appendMessage,
  getOrCreateConversation,
} = require('../lib/ai/conversations');
const { chatComplete: defaultChatComplete } = require('../lib/ai/client');
const { runAgent } = require('../lib/ai/agent');
const { validate } = require('../validators/middleware');
const { askQuestionSchema } = require('../validators/dashboard');
const { aiCallsQuerySchema } = require('../validators/ai');

const router = express.Router();

const askLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 60,
  message: { error: 'Too many AI requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

function getAskConversationExternalKey(req) {
  const explicitKey = req.get('X-YeneDesk-Device-Id') || req.get('X-Device-Id') || req.get('X-Session-Id');
  if (explicitKey && explicitKey.trim()) return `device:${explicitKey.trim()}`;

  if (req.auth?.type === 'session' && req.auth.csrf) {
    return `session:${req.auth.csrf}`;
  }

  return `${req.auth?.type || 'web'}:default`;
}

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

  const key = toolCall.id ?? toolCall.index ?? `tool_${toolCallMap.size}`;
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

async function runAsk(req, { stream = false, writeEvent } = {}) {
  const question = req.body.question;
  const conversation = getOrCreateConversation({
    surface: 'web',
    externalKey: getAskConversationExternalKey(req),
  });

  appendMessage(conversation.id, {
    role: 'user',
    content: question,
  });

  const result = await runAgent({
    surface: 'web',
    conversationId: conversation.id,
    input: { text: question },
    options: {
      requestId: `web:${conversation.id}:${Date.now()}`,
      chatComplete: stream ? createStreamingChatComplete(writeEvent) : undefined,
    },
  });
  const payload = responsePayload(result);

  appendMessage(conversation.id, {
    role: 'assistant',
    content: payload.reply,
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

  res.status(200);
  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  });
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  const payload = await runAsk(req, {
    stream: true,
    writeEvent: (eventName, eventPayload) => writeSseEvent(res, eventName, eventPayload),
  });
  writeSseEvent(res, 'done', payload);
  return res.end();
}));

module.exports = router;
