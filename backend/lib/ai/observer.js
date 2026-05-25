const db = require('../../database');
const { logger } = require('../logger');
const { priceCall } = require('./pricing');

function timestampMs(value) {
  if (value instanceof Date) return value.getTime();
  const parsed = Number(value);
  if (Number.isFinite(parsed)) return parsed;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? Date.now() : date.getTime();
}

function durationMs(startedAt, finishedAt) {
  return Math.max(0, Math.round(timestampMs(finishedAt) - timestampMs(startedAt)));
}

function numericOrNull(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function usageFromResponse(response = {}) {
  const usage = response.usage || response;
  return {
    prompt_tokens: numericOrNull(usage.prompt_tokens),
    completion_tokens: numericOrNull(usage.completion_tokens),
    cache_read_tokens: numericOrNull(usage.cache_read_tokens),
    cache_write_tokens: numericOrNull(usage.cache_write_tokens),
  };
}

function countToolCalls(response = {}) {
  if (Array.isArray(response.toolCalls)) return response.toolCalls.length;
  if (Array.isArray(response.tool_calls)) return response.tool_calls.length;
  return 0;
}

function statusCodeFor({ response, error }) {
  if (error?.name === 'AbortError') return 0;
  if (Number.isInteger(error?.upstreamStatus)) return error.upstreamStatus;
  if (Number.isInteger(response?.status_code)) return response.status_code;
  if (Number.isInteger(response?.statusCode)) return response.statusCode;
  return error ? null : 200;
}

function safeErrorMessage(error) {
  if (!error) return null;
  if (Number.isInteger(error.upstreamStatus)) {
    return `AI provider request failed (status ${error.upstreamStatus})`;
  }
  return 'AI request failed';
}

function record(input = {}, deps = {}) {
  const activeDb = deps.db || db;
  const activeLogger = deps.logger || logger;

  try {
    const {
      request_id = input.requestId || 'unknown',
      surface = 'system',
      call_purpose = input.callPurpose || 'unspecified',
      provider = 'unknown',
      adapter = 'unknown',
      model = 'unknown',
      started_at = input.startedAt || Date.now(),
      finished_at = input.finishedAt || Date.now(),
      response = null,
      error = null,
      retry_count = input.retryCount || 0,
    } = input;

    const usage = usageFromResponse(response || {});
    const cost = error ? null : priceCall(usage, model, provider);

    activeDb.prepare(`
      INSERT INTO ai_calls (
        request_id,
        surface,
        call_purpose,
        provider,
        adapter,
        model,
        prompt_tokens,
        completion_tokens,
        cache_read_tokens,
        cache_write_tokens,
        cost_usd,
        duration_ms,
        status_code,
        retry_count,
        finish_reason,
        tool_calls_count,
        error_message
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      request_id,
      surface,
      call_purpose,
      provider,
      adapter,
      model,
      usage.prompt_tokens,
      usage.completion_tokens,
      usage.cache_read_tokens,
      usage.cache_write_tokens,
      cost,
      durationMs(started_at, finished_at),
      statusCodeFor({ response, error }),
      retry_count,
      response?.finish_reason || response?.finishReason || null,
      countToolCalls(response || {}),
      safeErrorMessage(error),
    );
  } catch (observerError) {
    activeLogger.warn({ err: observerError }, 'failed to record ai call');
  }
}

module.exports = {
  record,
};
