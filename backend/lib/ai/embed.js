const crypto = require('node:crypto');
const db = require('../../database');
const { logger } = require('../logger');
const { chatComplete } = require('./client');
const { assertEmbeddingConfig } = require('./config');

const pendingEmbeds = new Set();
let embedNoteImplementation = null;

function tableExists(activeDb, name) {
  return Boolean(
    activeDb.prepare("SELECT name FROM sqlite_master WHERE type IN ('table', 'view') AND name = ?").get(name),
  );
}

function isSemanticEnabled(activeDb) {
  if (typeof activeDb.isSemanticEnabled === 'function') return activeDb.isSemanticEnabled();
  return typeof globalThis.isSemanticEnabled === 'function' && globalThis.isSemanticEnabled();
}

function hashContent(contentText) {
  return crypto.createHash('sha256').update(String(contentText || '')).digest('hex');
}

function vectorPayload(embedding) {
  if (!Array.isArray(embedding) || !embedding.length) {
    throw new Error('Embedding response did not include a vector');
  }
  return JSON.stringify(embedding.map((value) => Number(value)));
}

function writeEmbedding({ activeDb, noteId, embedding, model, contentHash }) {
  const tx = activeDb.transaction(() => {
    activeDb.prepare('DELETE FROM notes_vec WHERE note_id = ?').run(BigInt(noteId));
    activeDb.prepare('INSERT INTO notes_vec(note_id, embedding) VALUES (?, ?)').run(
      BigInt(noteId),
      vectorPayload(embedding),
    );
    activeDb.prepare(`
      INSERT INTO notes_vec_meta (note_id, model, content_hash, embedded_at)
      VALUES (?, ?, ?, datetime('now'))
      ON CONFLICT(note_id) DO UPDATE SET
        model = excluded.model,
        content_hash = excluded.content_hash,
        embedded_at = datetime('now')
    `).run(noteId, model, contentHash);
  });

  tx();
}

async function embedNote(noteId, contentText, options = {}) {
  const activeDb = options.db || db;
  if (!isSemanticEnabled(activeDb) || !tableExists(activeDb, 'notes_vec') || !tableExists(activeDb, 'notes_vec_meta')) {
    return { skipped: true, reason: 'semantic_disabled' };
  }

  const contentHash = hashContent(contentText);
  const existing = activeDb
    .prepare('SELECT content_hash FROM notes_vec_meta WHERE note_id = ?')
    .get(noteId);
  if (existing?.content_hash === contentHash) {
    return { skipped: true, reason: 'hash_match' };
  }

  const config = options.config || assertEmbeddingConfig();
  const complete = options.chatComplete || chatComplete;
  const result = await complete(
    {
      purpose: 'embed',
      input: String(contentText || ''),
    },
    {
      ...options,
      config,
      surface: options.surface || 'notes',
      callPurpose: 'embed',
      requestId: options.requestId || `embed:note:${noteId}`,
    },
  );

  writeEmbedding({
    activeDb,
    noteId,
    embedding: result.embedding,
    model: config.model,
    contentHash,
  });

  return {
    embedded: true,
    noteId,
    model: config.model,
    content_hash: contentHash,
  };
}

function scheduleEmbedNote(noteId, contentText, options = {}) {
  const run = embedNoteImplementation || embedNote;
  const promise = Promise.resolve()
    .then(() => run(noteId, contentText, options))
    .catch((error) => {
      logger.warn({ err: error, note_id: noteId }, 'failed to embed note');
      return { error };
    });

  pendingEmbeds.add(promise);
  promise.finally(() => pendingEmbeds.delete(promise));
  return promise;
}

async function flushPendingEmbeds() {
  while (pendingEmbeds.size) {
    await Promise.allSettled([...pendingEmbeds]);
  }
}

function setEmbedNoteImplementation(fn) {
  embedNoteImplementation = typeof fn === 'function' ? fn : null;
}

module.exports = {
  embedNote,
  flushPendingEmbeds,
  hashContent,
  scheduleEmbedNote,
  setEmbedNoteImplementation,
};
