const { afterEach, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Writable } = require('node:stream');
const { createTestApp } = require('./helpers/test-app');
const {
  createLogger,
  createRotatingFileStream,
  getLogFilePath,
  pruneLogFiles,
  requestContext,
  sanitizeRequestId,
} = require('../lib/logger');

const cleanups = [];

afterEach(() => {
  while (cleanups.length) {
    cleanups.pop()();
  }
});

function setupTestApp(options) {
  const context = createTestApp(options);
  cleanups.push(() => context.cleanup());
  return context;
}

function makeTempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yenedesk-logger-test-'));
  cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function nextTick() {
  return new Promise((resolve) => setImmediate(resolve));
}

describe('logger', () => {
  it('adds async request context to structured log lines', async () => {
    const chunks = [];
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(chunk.toString('utf8'));
        callback();
      },
    });
    const testLogger = createLogger({ stream, level: 'info' });

    requestContext.run({ request_id: 'req-123' }, () => {
      testLogger.info({ route: '/api/health' }, 'request completed');
    });

    await nextTick();
    const line = JSON.parse(chunks.join('').trim());
    assert.equal(line.request_id, 'req-123');
    assert.equal(line.route, '/api/health');
    assert.equal(line.message, 'request completed');
  });

  it('returns and propagates request IDs for HTTP requests', async () => {
    const { request } = setupTestApp();
    const response = await request.get('/api/health', {
      headers: { 'x-request-id': 'client-request-1' },
    });

    assert.equal(response.status, 200);
    assert.equal(response.headers['x-request-id'], 'client-request-1');
  });

  it('sanitizes unsafe request IDs', () => {
    assert.equal(sanitizeRequestId('abc-123'), 'abc-123');
    assert.equal(sanitizeRequestId('bad\nid'), '');
    assert.equal(sanitizeRequestId('x'.repeat(129)), '');
  });

  it('writes one JSONL file per local day and prunes retained files', async () => {
    const logDir = makeTempDir();
    const ancientPath = path.join(logDir, '2024-12-01.jsonl');
    fs.mkdirSync(logDir, { recursive: true });
    fs.writeFileSync(ancientPath, '{}\n');

    let current = new Date('2025-02-10T12:00:00');
    const stream = createRotatingFileStream({
      logDir,
      now: () => current,
      retentionDays: 30,
    });

    await new Promise((resolve, reject) => {
      stream.write('{"message":"first"}\n', (error) => (error ? reject(error) : resolve()));
    });
    current = new Date('2025-02-11T00:00:01');
    await new Promise((resolve, reject) => {
      stream.write('{"message":"second"}\n', (error) => (error ? reject(error) : resolve()));
    });
    await new Promise((resolve) => stream.end(resolve));

    assert.equal(fs.existsSync(getLogFilePath(logDir, new Date('2025-02-10T12:00:00'))), true);
    assert.equal(fs.existsSync(getLogFilePath(logDir, new Date('2025-02-11T00:00:01'))), true);
    assert.equal(fs.existsSync(ancientPath), false);
  });

  it('prunes log files older than the configured retention window', () => {
    const logDir = makeTempDir();
    fs.writeFileSync(path.join(logDir, '2025-01-01.jsonl'), '{}\n');
    fs.writeFileSync(path.join(logDir, '2025-01-20.jsonl'), '{}\n');

    const removed = pruneLogFiles(logDir, 14, new Date('2025-02-01T00:00:00'));

    assert.equal(removed, 1);
    assert.equal(fs.existsSync(path.join(logDir, '2025-01-01.jsonl')), false);
    assert.equal(fs.existsSync(path.join(logDir, '2025-01-20.jsonl')), true);
  });
});
