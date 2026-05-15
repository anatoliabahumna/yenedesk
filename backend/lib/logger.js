'use strict';

const { AsyncLocalStorage } = require('node:async_hooks');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Writable } = require('node:stream');

let pino = null;
try {
  pino = require('pino');
} catch {
  // pino is declared as a production dependency; this fallback keeps local
  // tests usable before dependencies have been installed.
}

const requestContext = new AsyncLocalStorage();
const DEFAULT_RETENTION_DAYS = 30;
const DEFAULT_LOG_DIR =
  process.env.NODE_ENV === 'test'
    ? path.join(os.tmpdir(), 'yenedesk-backend-logs')
    : path.join(__dirname, '..', 'logs');

function parsePositiveInt(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getLogFilePath(logDir, date = new Date()) {
  return path.join(logDir, `${localDateKey(date)}.jsonl`);
}

function pruneLogFiles(logDir, retentionDays = DEFAULT_RETENTION_DAYS, reference = new Date()) {
  if (!fs.existsSync(logDir)) return 0;

  const cutoff = new Date(reference.getTime() - retentionDays * 86400000);
  let removed = 0;

  for (const entry of fs.readdirSync(logDir, { withFileTypes: true })) {
    if (!entry.isFile() || !/^\d{4}-\d{2}-\d{2}\.jsonl$/.test(entry.name)) continue;

    const date = new Date(`${entry.name.slice(0, 10)}T00:00:00`);
    if (Number.isNaN(date.getTime()) || date >= cutoff) continue;

    fs.rmSync(path.join(logDir, entry.name), { force: true });
    removed += 1;
  }

  return removed;
}

function createRotatingFileStream(options = {}) {
  const logDir = options.logDir || process.env.LOG_DIR || DEFAULT_LOG_DIR;
  const retentionDays = parsePositiveInt(
    options.retentionDays || process.env.LOG_RETENTION_DAYS,
    DEFAULT_RETENTION_DAYS,
  );
  const now = options.now || (() => new Date());
  let activeDate = '';
  let activeStream = null;

  function rotateIfNeeded() {
    const currentDate = localDateKey(now());
    if (currentDate === activeDate && activeStream) return activeStream;

    if (activeStream) activeStream.end();

    fs.mkdirSync(logDir, { recursive: true });
    pruneLogFiles(logDir, retentionDays, now());
    activeDate = currentDate;
    activeStream = fs.createWriteStream(getLogFilePath(logDir, now()), { flags: 'a' });
    return activeStream;
  }

  return new Writable({
    write(chunk, _encoding, callback) {
      rotateIfNeeded().write(chunk, callback);
    },
    final(callback) {
      if (!activeStream) return callback();
      activeStream.end(callback);
    },
  });
}

function serializeError(error) {
  if (!(error instanceof Error)) return error;
  return {
    type: error.name,
    message: error.message,
    stack: error.stack,
    code: error.code,
  };
}

function normalizeLogArgs(args) {
  const parts = [...args];
  let message = '';
  let fields = {};

  if (typeof parts[parts.length - 1] === 'string') {
    message = parts.pop();
  }

  if (parts[0] instanceof Error) {
    fields.err = serializeError(parts.shift());
  }

  if (parts[0] && typeof parts[0] === 'object') {
    fields = { ...fields, ...parts.shift() };
    if (fields.err instanceof Error) fields.err = serializeError(fields.err);
  }

  return { fields, message };
}

function createFallbackLogger(stream, bindings = {}) {
  function write(level, args) {
    const { fields, message } = normalizeLogArgs(args);
    const context = requestContext.getStore() || {};
    const line = {
      time: new Date().toISOString(),
      level,
      ...context,
      ...bindings,
      ...fields,
      message,
    };
    stream.write(`${JSON.stringify(line)}\n`);
  }

  return {
    child(childBindings = {}) {
      return createFallbackLogger(stream, { ...bindings, ...childBindings });
    },
    debug(...args) {
      write('debug', args);
    },
    info(...args) {
      write('info', args);
    },
    warn(...args) {
      write('warn', args);
    },
    error(...args) {
      write('error', args);
    },
  };
}

function createLogger(options = {}) {
  const stream = options.stream || createRotatingFileStream(options);

  if (!pino) {
    return createFallbackLogger(stream);
  }

  return pino(
    {
      base: null,
      level: options.level || process.env.LOG_LEVEL || (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
      messageKey: 'message',
      timestamp: pino.stdTimeFunctions.isoTime,
      serializers: {
        err: pino.stdSerializers.err,
      },
      mixin() {
        return requestContext.getStore() || {};
      },
    },
    stream,
  );
}

function sanitizeRequestId(value) {
  const id = String(value || '').trim();
  if (!id || id.length > 128 || /[\r\n]/.test(id)) return '';
  return id;
}

function createRequestId() {
  return crypto.randomUUID();
}

function requestIdMiddleware(req, res, next) {
  const requestId = sanitizeRequestId(req.get('x-request-id')) || createRequestId();
  req.id = requestId;
  req.logger = logger.child({ request_id: requestId });
  res.set('X-Request-Id', requestId);

  requestContext.run({ request_id: requestId }, next);
}

const logger = createLogger();

module.exports = {
  createLogger,
  createRequestId,
  createRotatingFileStream,
  getLogFilePath,
  logger,
  localDateKey,
  pruneLogFiles,
  requestContext,
  requestIdMiddleware,
  sanitizeRequestId,
};
