// Unit tests for the three AI provider adapters and the unified client.
//
// These tests use a stub `fetch` to verify each adapter:
//   1. Sends the right URL, headers, and body shape for its provider
//   2. Parses provider-specific responses into the neutral
//      { content, toolCalls } shape that lib/integrations/ai-workspace.js expects
//
// If you add a new provider, add a stanza here.

const test = require('node:test');
const assert = require('node:assert');

const openaiCompatible = require('../lib/ai/providers/openai-compatible');
const anthropic = require('../lib/ai/providers/anthropic');
const gemini = require('../lib/ai/providers/gemini');
const { chatComplete, ADAPTERS } = require('../lib/ai/client');
const { createTestApp } = require('./helpers/test-app');

const SAMPLE_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'capture_items',
      description: 'demo',
      parameters: { type: 'object', properties: {} },
    },
  },
];

const COMMON_REQUEST = {
  system: 'You are a test.',
  messages: [{ role: 'user', content: 'hello' }],
  tools: SAMPLE_TOOLS,
  toolChoice: 'auto',
  temperature: 0.1,
  maxTokens: 200,
};
const IMAGE_ATTACHMENT = {
  type: 'image',
  mime: 'image/jpeg',
  data: Buffer.from([1, 2, 3]),
};

const NOOP_OBSERVER = Object.freeze({ record() {} });
const FAST_RETRY_OPTIONS = Object.freeze({
  baseMs: 0,
  sleep: async () => {},
  random: () => 0.5,
});

function fakeFetch(captured, responseJson) {
  return async (url, init) => {
    captured.url = url;
    captured.headers = init.headers;
    captured.body = JSON.parse(init.body);
    return {
      ok: true,
      status: 200,
      json: async () => responseJson,
      text: async () => JSON.stringify(responseJson),
    };
  };
}

function sseData(payload) {
  return `data: ${typeof payload === 'string' ? payload : JSON.stringify(payload)}\n\n`;
}

function fakeStreamFetch(captured, chunks) {
  return async (url, init) => {
    captured.url = url;
    captured.headers = init.headers;
    captured.body = JSON.parse(init.body);
    return {
      ok: true,
      status: 200,
      body: new ReadableStream({
        start(controller) {
          const encoder = new TextEncoder();
          for (const chunk of chunks) {
            controller.enqueue(encoder.encode(chunk));
          }
          controller.close();
        },
      }),
      text: async () => chunks.join(''),
    };
  };
}

// ---------- openai-compatible ----------

test('openai-compatible: builds correct request shape and parses tool calls', async () => {
  const captured = {};
  const result = await chatComplete(COMMON_REQUEST, {
    fetchImpl: fakeFetch(captured, {
      choices: [{
        message: {
          content: null,
          tool_calls: [{
            id: 'call_1',
            function: { name: 'capture_items', arguments: '{"items":[]}' },
          }],
        },
      }],
    }),
    observer: NOOP_OBSERVER,
    retryOptions: FAST_RETRY_OPTIONS,
    config: {
      provider: 'openai',
      adapter: 'openai-compatible',
      baseURL: 'https://api.example.com/v1',
      model: 'gpt-test',
      apiKey: 'sk-test',
      apiKeyEnvName: 'OPENAI_API_KEY',
    },
  });

  assert.equal(captured.url, 'https://api.example.com/v1/chat/completions');
  assert.equal(captured.headers.Authorization, 'Bearer sk-test');
  assert.equal(captured.body.model, 'gpt-test');
  assert.equal(captured.body.messages[0].role, 'system');
  assert.equal(captured.body.messages[0].content, 'You are a test.');
  assert.equal(captured.body.messages[1].role, 'user');
  assert.equal(captured.body.tool_choice, 'auto');
  assert.equal(captured.body.tools.length, 1);

  assert.equal(result.toolCalls.length, 1);
  assert.equal(result.toolCalls[0].name, 'capture_items');
  assert.equal(result.toolCalls[0].arguments, '{"items":[]}');
});

test('openai-compatible: maps strict function choice shorthand and response_format', async () => {
  const captured = {};
  await chatComplete(
    {
      ...COMMON_REQUEST,
      toolChoice: { type: 'function', name: 'answer_query' },
      responseFormat: {
        type: 'json_schema',
        name: 'answer_query_response',
        strict: true,
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['reply'],
          properties: { reply: { type: 'string' } },
        },
      },
    },
    {
      fetchImpl: fakeFetch(captured, {
        choices: [{ message: { content: null, tool_calls: [] } }],
      }),
      observer: NOOP_OBSERVER,
      retryOptions: FAST_RETRY_OPTIONS,
      config: {
        provider: 'openai',
        adapter: 'openai-compatible',
        baseURL: 'https://api.example.com/v1',
        model: 'gpt-test',
        apiKey: 'sk-test',
        apiKeyEnvName: 'OPENAI_API_KEY',
      },
    },
  );

  assert.deepEqual(captured.body.tool_choice, {
    type: 'function',
    function: { name: 'answer_query' },
  });
  assert.equal(captured.body.response_format.type, 'json_schema');
  assert.equal(captured.body.response_format.json_schema.name, 'answer_query_response');
  assert.equal(captured.body.response_format.json_schema.strict, true);
  assert.deepEqual(captured.body.response_format.json_schema.schema.required, ['reply']);
});

test('openai-compatible: inserts image attachments as image_url content blocks', () => {
  const body = openaiCompatible.buildRequestBody({
    ...COMMON_REQUEST,
    model: 'gpt-test',
    attachments: [IMAGE_ATTACHMENT],
  });

  assert.deepEqual(body.messages[1].content, [
    { type: 'text', text: 'hello' },
    { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AQID' } },
  ]);
});

test('openai-compatible: builds embedding requests and parses vectors', async () => {
  const captured = {};
  const result = await chatComplete(
    {
      purpose: 'embed',
      input: 'semantic note text',
    },
    {
      fetchImpl: fakeFetch(captured, {
        data: [{ embedding: [0.1, 0.2, 0.3] }],
        usage: { prompt_tokens: 4, total_tokens: 4 },
      }),
      observer: NOOP_OBSERVER,
      retryOptions: FAST_RETRY_OPTIONS,
      config: {
        provider: 'openai',
        adapter: 'openai-compatible',
        baseURL: 'https://api.example.com/v1',
        model: 'text-embedding-3-small',
        apiKey: 'sk-test',
        apiKeyEnvName: 'OPENAI_API_KEY',
      },
    },
  );

  assert.equal(captured.url, 'https://api.example.com/v1/embeddings');
  assert.deepEqual(captured.body, {
    model: 'text-embedding-3-small',
    input: 'semantic note text',
  });
  assert.deepEqual(result.embedding, [0.1, 0.2, 0.3]);
});

test('openai-compatible: streams normalized events and records observer totals', async () => {
  const context = createTestApp();
  try {
    const { chatComplete: observedChatComplete } = require('../lib/ai/client');
    const captured = {};
    const iterator = await observedChatComplete(
      {
        ...COMMON_REQUEST,
        stream: true,
      },
      {
        requestId: 'req-openai-stream',
        surface: 'test',
        callPurpose: 'stream-test',
        retryOptions: FAST_RETRY_OPTIONS,
        fetchImpl: fakeStreamFetch(captured, [
          sseData({ choices: [{ delta: { content: 'Hel' } }] }),
          sseData({
            choices: [{
              delta: {
                tool_calls: [{
                  index: 0,
                  id: 'call_1',
                  function: { name: 'capture_items', arguments: '{"items":[]}' },
                }],
              },
            }],
          }),
          sseData({
            choices: [{ delta: { content: 'lo' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 8, completion_tokens: 3 },
          }),
          sseData('[DONE]'),
        ]),
        config: {
          provider: 'openai',
          adapter: 'openai-compatible',
          baseURL: 'https://api.example.com/v1',
          model: 'gpt-test',
          apiKey: 'sk-test',
          apiKeyEnvName: 'OPENAI_API_KEY',
        },
      },
    );

    const events = [];
    for await (const event of iterator) events.push(event);

    assert.equal(captured.body.stream, true);
    assert.deepEqual(captured.body.stream_options, { include_usage: true });
    assert.deepEqual(events.filter((event) => event.delta).map((event) => event.delta), ['Hel', 'lo']);
    assert.equal(events.find((event) => event.tool_call)?.tool_call.name, 'capture_items');
    assert.equal(events.at(-1).done, true);

    const row = context.db.prepare(`
      SELECT prompt_tokens, completion_tokens, tool_calls_count, finish_reason
      FROM ai_calls
      WHERE request_id = ?
    `).get('req-openai-stream');

    assert.equal(row.prompt_tokens, 8);
    assert.equal(row.completion_tokens, 3);
    assert.equal(row.tool_calls_count, 1);
    assert.equal(row.finish_reason, 'stop');
  } finally {
    context.cleanup();
  }
});

// ---------- anthropic ----------

test('anthropic: lifts system to top-level, converts tools, parses tool_use blocks', async () => {
  const captured = {};
  const result = await chatComplete(COMMON_REQUEST, {
    fetchImpl: fakeFetch(captured, {
      content: [
        { type: 'text', text: 'sure thing' },
        { type: 'tool_use', id: 'tu_1', name: 'capture_items', input: { items: [{ kind: 'note' }] } },
      ],
    }),
    observer: NOOP_OBSERVER,
    retryOptions: FAST_RETRY_OPTIONS,
    config: {
      provider: 'anthropic',
      adapter: 'anthropic',
      baseURL: 'https://api.anthropic.com/v1',
      model: 'claude-test',
      apiKey: 'k-test',
      apiKeyEnvName: 'ANTHROPIC_API_KEY',
    },
  });

  assert.equal(captured.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(captured.headers['x-api-key'], 'k-test');
  assert.equal(captured.headers['anthropic-version'], '2023-06-01');
  assert.equal(captured.headers['anthropic-beta'], 'prompt-caching-2024-07-31');
  assert.deepEqual(captured.body.system, [{
    type: 'text',
    text: 'You are a test.',
    cache_control: { type: 'ephemeral' },
  }]);
  // Anthropic messages must NOT include the system role.
  assert.equal(captured.body.messages.find((m) => m.role === 'system'), undefined);
  // Tools converted: no `function` wrapper, has input_schema.
  assert.equal(captured.body.tools[0].name, 'capture_items');
  assert.equal(captured.body.tools[0].input_schema.type, 'object');
  // Tool choice mapped: 'auto' -> { type: 'auto' }.
  assert.deepEqual(captured.body.tool_choice, { type: 'auto', disable_parallel_tool_use: false });

  assert.equal(result.content, 'sure thing');
  assert.equal(result.toolCalls.length, 1);
  assert.equal(result.toolCalls[0].name, 'capture_items');
  assert.equal(JSON.parse(result.toolCalls[0].arguments).items[0].kind, 'note');
});

test('anthropic: maps explicit-function tool_choice to { type: tool, name }', async () => {
  const captured = {};
  await chatComplete(
    { ...COMMON_REQUEST, toolChoice: { type: 'function', function: { name: 'answer_query' } } },
    {
      fetchImpl: fakeFetch(captured, { content: [{ type: 'text', text: '' }] }),
      observer: NOOP_OBSERVER,
      retryOptions: FAST_RETRY_OPTIONS,
      config: {
        provider: 'anthropic', adapter: 'anthropic',
        baseURL: 'https://api.anthropic.com/v1', model: 'claude-test',
        apiKey: 'k', apiKeyEnvName: 'ANTHROPIC_API_KEY',
      },
    },
  );
  assert.deepEqual(captured.body.tool_choice, {
    type: 'tool',
    name: 'answer_query',
    disable_parallel_tool_use: false,
  });
});

test('anthropic: inserts image attachments as base64 image blocks', () => {
  const body = anthropic.buildRequestBody({
    ...COMMON_REQUEST,
    model: 'claude-test',
    attachments: [IMAGE_ATTACHMENT],
  });

  assert.deepEqual(body.messages[0].content, [
    { type: 'text', text: 'hello' },
    {
      type: 'image',
      source: {
        type: 'base64',
        media_type: 'image/jpeg',
        data: 'AQID',
      },
    },
  ]);
});

test('anthropic: cache usage fields populate observer row', async () => {
  const context = createTestApp();
  try {
    const { chatComplete: observedChatComplete } = require('../lib/ai/client');

    const result = await observedChatComplete(COMMON_REQUEST, {
      requestId: 'req-anthropic-cache',
      surface: 'test',
      callPurpose: 'anthropic-cache-test',
      retryOptions: FAST_RETRY_OPTIONS,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          content: [{ type: 'text', text: 'cached response' }],
          usage: {
            input_tokens: 120,
            output_tokens: 18,
            cache_read_input_tokens: 90,
            cache_creation_input_tokens: 30,
          },
        }),
        text: async () => '{}',
      }),
      config: {
        provider: 'anthropic',
        adapter: 'anthropic',
        baseURL: 'https://api.anthropic.com/v1',
        model: 'claude-sonnet-4-5',
        apiKey: 'k-test',
        apiKeyEnvName: 'ANTHROPIC_API_KEY',
      },
    });

    assert.equal(result.content, 'cached response');

    const row = context.db.prepare(`
      SELECT prompt_tokens, completion_tokens, cache_read_tokens, cache_write_tokens
      FROM ai_calls
      WHERE request_id = ?
    `).get('req-anthropic-cache');

    assert.equal(row.prompt_tokens, 120);
    assert.equal(row.completion_tokens, 18);
    assert.equal(row.cache_read_tokens, 90);
    assert.equal(row.cache_write_tokens, 30);
  } finally {
    context.cleanup();
  }
});

// ---------- gemini ----------

test('gemini: model in URL, key in query, system in systemInstruction, parses functionCall', async () => {
  const captured = {};
  const result = await chatComplete(COMMON_REQUEST, {
    fetchImpl: fakeFetch(captured, {
      candidates: [{
        content: {
          parts: [
            { text: 'okay' },
            { functionCall: { name: 'capture_items', args: { items: [{ kind: 'note' }] } } },
          ],
        },
      }],
    }),
    observer: NOOP_OBSERVER,
    retryOptions: FAST_RETRY_OPTIONS,
    config: {
      provider: 'gemini',
      adapter: 'gemini',
      baseURL: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-test',
      apiKey: 'g-test',
      apiKeyEnvName: 'GEMINI_API_KEY',
    },
  });

  assert.ok(captured.url.startsWith('https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent?key=g-test'));
  // Headers do NOT include Authorization for Gemini.
  assert.equal(captured.headers.Authorization, undefined);
  assert.equal(captured.body.systemInstruction.parts[0].text, 'You are a test.');
  // Messages converted to contents with role 'user' (assistant would be 'model').
  assert.equal(captured.body.contents[0].role, 'user');
  // Tools wrapped in functionDeclarations.
  assert.equal(captured.body.tools[0].functionDeclarations[0].name, 'capture_items');

  assert.equal(result.content, 'okay');
  assert.equal(result.toolCalls.length, 1);
  assert.equal(result.toolCalls[0].name, 'capture_items');
  assert.equal(JSON.parse(result.toolCalls[0].arguments).items[0].kind, 'note');
});

test('gemini: inserts image attachments as inline_data parts', () => {
  const body = gemini.buildRequestBody({
    ...COMMON_REQUEST,
    model: 'gemini-test',
    attachments: [IMAGE_ATTACHMENT],
  });

  assert.deepEqual(body.contents[0].parts, [
    { text: 'hello' },
    { inline_data: { mime_type: 'image/jpeg', data: 'AQID' } },
  ]);
});

// ---------- error path ----------

test('client: drops image attachments when adapter vision is disabled', async () => {
  const original = ADAPTERS['openai-compatible'];
  ADAPTERS['openai-compatible'] = {
    ...original,
    CAPABILITIES: { ...original.CAPABILITIES, vision: false },
  };

  try {
    const captured = {};
    await chatComplete(
      { ...COMMON_REQUEST, attachments: [IMAGE_ATTACHMENT] },
      {
        fetchImpl: fakeFetch(captured, {
          choices: [{ message: { content: 'text-only fallback', tool_calls: [] } }],
        }),
        observer: NOOP_OBSERVER,
        retryOptions: FAST_RETRY_OPTIONS,
        config: {
          provider: 'openai',
          adapter: 'openai-compatible',
          baseURL: 'https://api.example.com/v1',
          model: 'gpt-test',
          apiKey: 'sk-test',
          apiKeyEnvName: 'OPENAI_API_KEY',
        },
      },
    );

    assert.match(captured.body.messages[1].content, /image attachment dropped/);
    assert.match(captured.body.messages[1].content, /vision disabled/);
    assert.equal(JSON.stringify(captured.body).includes('image_url'), false);
  } finally {
    ADAPTERS['openai-compatible'] = original;
  }
});

test('client: surfaces non-2xx as Error with status', async () => {
  const errorFetch = async () => ({
    ok: false,
    status: 429,
    text: async () => 'rate limited',
    json: async () => ({}),
  });
  await assert.rejects(
    chatComplete(COMMON_REQUEST, {
      fetchImpl: errorFetch,
      observer: NOOP_OBSERVER,
      retryOptions: FAST_RETRY_OPTIONS,
      config: {
        provider: 'openai', adapter: 'openai-compatible',
        baseURL: 'https://api.example.com/v1', model: 'm', apiKey: 'k',
        apiKeyEnvName: 'OPENAI_API_KEY',
      },
    }),
    (err) =>
      err.status === 502 &&            // normalized to gateway-style status for the client
      err.upstreamStatus === 429 &&    // original upstream status preserved
      err.expose === true &&           // surfaced through errorHandler instead of "Internal server error"
      /openai/.test(err.message) &&
      /rate limited/.test(err.message),
  );
});

test('client: retries transient failures and records one observer row', async () => {
  const context = createTestApp();
  try {
    const { chatComplete: observedChatComplete } = require('../lib/ai/client');
    let calls = 0;

    const result = await observedChatComplete(COMMON_REQUEST, {
      requestId: 'req-ai-adapter-retry',
      surface: 'test',
      callPurpose: 'ai-adapter-test',
      retryOptions: FAST_RETRY_OPTIONS,
      fetchImpl: async () => {
        calls += 1;
        if (calls === 1) {
          return {
            ok: false,
            status: 502,
            text: async () => 'temporary gateway error',
            json: async () => ({}),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [{
              message: {
                content: 'recovered',
                tool_calls: [],
              },
            }],
          }),
          text: async () => '{}',
        };
      },
      config: {
        provider: 'openai',
        adapter: 'openai-compatible',
        baseURL: 'https://api.example.com/v1',
        model: 'gpt-test',
        apiKey: 'sk-test',
        apiKeyEnvName: 'OPENAI_API_KEY',
      },
    });

    assert.equal(result.content, 'recovered');
    assert.equal(calls, 2);

    const rows = context.db.prepare(`
      SELECT request_id, surface, call_purpose, provider, adapter, model, status_code, retry_count, error_message
      FROM ai_calls
      WHERE request_id = ?
    `).all('req-ai-adapter-retry');

    assert.equal(rows.length, 1);
    assert.equal(rows[0].surface, 'test');
    assert.equal(rows[0].call_purpose, 'ai-adapter-test');
    assert.equal(rows[0].provider, 'openai');
    assert.equal(rows[0].adapter, 'openai-compatible');
    assert.equal(rows[0].model, 'gpt-test');
    assert.equal(rows[0].status_code, 200);
    assert.equal(rows[0].retry_count, 1);
    assert.equal(rows[0].error_message, null);
  } finally {
    context.cleanup();
  }
});

// ---------- gemini schema sanitizer ----------
//
// Gemini's function-calling schema is a subset of JSON Schema — it rejects
// `additionalProperties`, `default`, `oneOf`, `allOf`, and bare `anyOf`.
// Regression test: feed the *actual* tool definitions used by the AI ask
// flow through the adapter and assert none of those keywords leak through.

test('gemini: sanitizes the real tool definitions to Gemini-accepted subset', () => {
  const { ALL_TOOLS } = require('../lib/integrations/ai-workspace');
  const body = gemini.buildRequestBody({
    model: 'm',
    system: 'sys',
    messages: [{ role: 'user', content: 'hi' }],
    tools: ALL_TOOLS,
    toolChoice: 'auto',
    temperature: 0.1,
    maxTokens: 100,
  });
  const json = JSON.stringify(body);
  for (const banned of ['additionalProperties', '"oneOf"', '"allOf"', '"default"']) {
    assert.equal(json.includes(banned), false, `Gemini payload still contains ${banned}`);
  }
  // anyOf with a [T, null] pair should have been collapsed into nullable.
  // Bare anyOf without the null pattern is also dropped, so it must be gone too.
  assert.equal(json.includes('"anyOf"'), false, 'Gemini payload still contains anyOf');
});

// ---------- adapter exports sanity ----------

test('every adapter exposes the required surface', () => {
  for (const adapter of [openaiCompatible, anthropic, gemini]) {
    assert.deepEqual(Object.keys(adapter.CAPABILITIES).sort(), ['audio', 'prompt_cache', 'streaming', 'vision']);
    assert.equal(typeof adapter.CAPABILITIES.vision, 'boolean');
    assert.equal(typeof adapter.endpointPath, 'function');
    assert.equal(typeof adapter.buildHeaders, 'function');
    assert.equal(typeof adapter.buildRequestBody, 'function');
    assert.equal(typeof adapter.parseResponse, 'function');
    assert.equal(typeof adapter.parseStream, 'function');
    assert.equal(typeof adapter.parseUsage, 'function');
  }
});
