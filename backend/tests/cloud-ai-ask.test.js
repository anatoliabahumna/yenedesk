const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const backendRoot = path.resolve(__dirname, '..');

function clearBackendModules() {
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(backendRoot) && !key.includes(`${path.sep}tests${path.sep}`)) {
      delete require.cache[key];
    }
  }
}

function installMock(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  require.cache[resolved] = {
    id: resolved,
    filename: resolved,
    loaded: true,
    exports,
  };
}

function stream(events) {
  return {
    async *[Symbol.asyncIterator]() {
      for (const event of events) yield event;
    },
  };
}

test('cloud AI SSE adapter emits token and tool_call events', async () => {
  clearBackendModules();
  installMock('../lib/ai/client', {
    chatComplete: async (request) => {
      assert.equal(request.stream, true);
      return stream([
        { delta: 'Hello ' },
        { tool_call: { id: 'call_1', index: 0, name: 'query_data', arguments: '{"module":' } },
        { tool_call: { id: 'call_1', index: 0, arguments: '"tasks"}' } },
        { delta: 'there' },
      ]);
    },
  });

  try {
    const router = require('../routes/cloud');
    const emitted = [];
    const chatComplete = router._test.createStreamingChatComplete((event, payload) => emitted.push({ event, payload }));
    const result = await chatComplete({ messages: [] }, {});

    assert.equal(result.content, 'Hello there');
    assert.deepEqual(result.toolCalls, [{
      id: 'call_1',
      index: 0,
      name: 'query_data',
      arguments: '{"module":"tasks"}',
    }]);
    assert.deepEqual(emitted.map((item) => item.event), ['token', 'tool_call', 'tool_call', 'token']);
    assert.deepEqual(emitted[0].payload, { delta: 'Hello ' });
    assert.equal(emitted[1].payload.tool_call.name, 'query_data');
  } finally {
    clearBackendModules();
  }
});

test('cloud AI SSE helpers write done and error frames and detect Accept headers', () => {
  clearBackendModules();
  try {
    const router = require('../routes/cloud');
    const chunks = [];
    let flushed = 0;
    const res = {
      write: (chunk) => chunks.push(chunk),
      flush: () => { flushed += 1; },
    };

    router._test.writeSseEvent(res, 'done', { reply: 'ok' });
    router._test.writeSseEvent(res, 'error', { error: 'provider failed' });

    assert.equal(flushed, 2);
    assert.match(chunks.join(''), /event: done\ndata: {"reply":"ok"}\n\n/);
    assert.match(chunks.join(''), /event: error\ndata: {"error":"provider failed"}\n\n/);
    assert.equal(router._test.wantsEventStream({ get: () => 'application/json, text/event-stream' }), true);
    assert.equal(router._test.wantsEventStream({ get: () => 'application/json' }), false);
  } finally {
    clearBackendModules();
  }
});

test('cloud AI ask limiter is keyed by authenticated owner', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '../routes/cloud.js'), 'utf8');

  assert.match(source, /keyGenerator:\s*\(req\) =>/);
  assert.match(source, /user:\$\{ownerId\}/);
  assert.match(source, /rateLimit\.ipKeyGenerator/);
});
