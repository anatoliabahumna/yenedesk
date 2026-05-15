const { after, before, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { fetchWithTimeout } = require('../lib/http-client');

let server;
let baseUrl;

before(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const delayMs = Number(url.searchParams.get('delayMs') || 0);

    const timeout = setTimeout(() => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, delayMs }));
    }, delayMs);
    res.on('close', () => clearTimeout(timeout));
  });

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

describe('fetchWithTimeout', () => {
  it('returns successful responses before the timeout', async () => {
    const response = await fetchWithTimeout(`${baseUrl}/?delayMs=100`, {}, { timeoutMs: 1000 });
    const body = await response.json();

    assert.equal(response.ok, true);
    assert.deepEqual(body, { ok: true, delayMs: 100 });
  });

  it('aborts delayed responses after the configured timeout', async () => {
    await assert.rejects(
      () => fetchWithTimeout(`${baseUrl}/?delayMs=30000`, {}, { timeoutMs: 50 }),
      { name: 'AbortError' },
    );
  });
});
