const test = require('node:test');
const assert = require('node:assert/strict');
const { createTestApp } = require('./helpers/test-app');

const EMBED_CONFIG = Object.freeze({
  provider: 'openai',
  adapter: 'openai-compatible',
  baseURL: 'https://api.example.com/v1',
  model: 'text-embedding-3-small',
  apiKey: 'sk-test',
  apiKeyEnvName: 'OPENAI_API_KEY',
});

function sampleEmbedding(seed = 0) {
  return Array.from({ length: 1536 }, (_value, index) => (index + seed) / 1536);
}

function createEmbeddingStub() {
  const calls = [];
  return {
    calls,
    chatComplete: async (request, options) => {
      calls.push({ request, options });
      return { embedding: sampleEmbedding(calls.length) };
    },
  };
}

test('embedNote writes vector metadata, updates changed content, and skips matching hashes', async () => {
  const context = createTestApp();
  try {
    const { embedNote, hashContent } = require('../lib/ai/embed');
    const stub = createEmbeddingStub();
    const noteId = context.db
      .prepare("INSERT INTO notes (title, content, content_text, kind) VALUES (?, ?, ?, 'note')")
      .run('Embedding target', '<p>alpha</p>', 'alpha').lastInsertRowid;

    await embedNote(noteId, 'alpha', {
      chatComplete: stub.chatComplete,
      config: EMBED_CONFIG,
    });

    assert.equal(context.db.prepare('SELECT COUNT(*) AS count FROM notes_vec').get().count, 1);
    assert.equal(
      context.db.prepare('SELECT content_hash FROM notes_vec_meta WHERE note_id = ?').get(noteId).content_hash,
      hashContent('alpha'),
    );
    assert.equal(stub.calls.length, 1);
    assert.equal(stub.calls[0].request.purpose, 'embed');
    assert.equal(stub.calls[0].options.callPurpose, 'embed');

    await embedNote(noteId, 'alpha', {
      chatComplete: stub.chatComplete,
      config: EMBED_CONFIG,
    });
    assert.equal(stub.calls.length, 1);

    await embedNote(noteId, 'beta', {
      chatComplete: stub.chatComplete,
      config: EMBED_CONFIG,
    });
    assert.equal(stub.calls.length, 2);
    assert.equal(
      context.db.prepare('SELECT content_hash FROM notes_vec_meta WHERE note_id = ?').get(noteId).content_hash,
      hashContent('beta'),
    );
    assert.equal(context.db.prepare('SELECT COUNT(*) AS count FROM notes_vec').get().count, 1);
  } finally {
    context.cleanup();
  }
});

test('notes route schedules embeddings for created notes', async () => {
  const context = createTestApp();
  try {
    const { embedNote, flushPendingEmbeds, setEmbedNoteImplementation } = require('../lib/ai/embed');
    const stub = createEmbeddingStub();
    setEmbedNoteImplementation((noteId, contentText) => embedNote(noteId, contentText, {
      chatComplete: stub.chatComplete,
      config: EMBED_CONFIG,
    }));

    try {
      for (const title of ['One', 'Two', 'Three']) {
        const response = await context.request.post('/api/notes', {
          body: { title, content: `<p>${title} body</p>` },
        });
        assert.equal(response.status, 201);
      }

      await flushPendingEmbeds();
      assert.equal(context.db.prepare('SELECT COUNT(*) AS count FROM notes_vec').get().count, 3);
      assert.equal(context.db.prepare('SELECT COUNT(*) AS count FROM notes_vec_meta').get().count, 3);
      assert.equal(stub.calls.length, 3);
    } finally {
      setEmbedNoteImplementation(null);
    }
  } finally {
    context.cleanup();
  }
});

test('ingestion apply schedules embeddings for note and journal actions', async () => {
  const context = createTestApp();
  try {
    const {
      embedNote,
      flushPendingEmbeds,
      setEmbedNoteImplementation,
    } = require('../lib/ai/embed');
    const { applyIngestion, createIngestion } = require('../lib/integrations/message-ingestions');
    const stub = createEmbeddingStub();
    setEmbedNoteImplementation((noteId, contentText) => embedNote(noteId, contentText, {
      chatComplete: stub.chatComplete,
      config: EMBED_CONFIG,
    }));

    try {
      const ingestion = createIngestion({
        provider: 'telegram',
        providerUserId: '12345',
        providerChatId: '555',
        providerMessageId: 'embed-ingestion',
        rawText: 'capture note and journal',
        draftActions: [
          { kind: 'note', title: 'Insurance', content: 'Policy 8842' },
          { kind: 'journal', title: 'Day', content: 'Walked by the river' },
        ],
      });

      const result = applyIngestion(ingestion.id);
      assert.equal(result.created.notes.length, 2);

      await flushPendingEmbeds();
      assert.equal(context.db.prepare('SELECT COUNT(*) AS count FROM notes_vec').get().count, 2);
      assert.equal(stub.calls.length, 2);
    } finally {
      setEmbedNoteImplementation(null);
    }
  } finally {
    context.cleanup();
  }
});
