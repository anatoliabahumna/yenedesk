const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const backendRoot = path.resolve(__dirname, '..');

function clearBackendModuleCache() {
  for (const cacheKey of Object.keys(require.cache)) {
    if (cacheKey.startsWith(backendRoot) && !cacheKey.includes(`${path.sep}tests${path.sep}`)) {
      delete require.cache[cacheKey];
    }
  }
}

function withTempDatabase(run) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yenedesk-db-test-'));
  const previousDatabasePath = process.env.DATABASE_PATH;
  const previousLogDir = process.env.LOG_DIR;
  const previousNodeEnv = process.env.NODE_ENV;

  process.env.DATABASE_PATH = path.join(tempDir, 'database.db');
  process.env.LOG_DIR = path.join(tempDir, 'logs');
  process.env.NODE_ENV = 'test';
  clearBackendModuleCache();

  try {
    return run();
  } finally {
    clearBackendModuleCache();
    if (previousDatabasePath === undefined) delete process.env.DATABASE_PATH;
    else process.env.DATABASE_PATH = previousDatabasePath;
    if (previousLogDir === undefined) delete process.env.LOG_DIR;
    else process.env.LOG_DIR = previousLogDir;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

test('database loads sqlite-vec when available and exposes semantic status', () => {
  withTempDatabase(() => {
    const db = require('../database');
    try {
      assert.equal(typeof db.isSemanticEnabled, 'function');
      assert.equal(db.isSemanticEnabled(), true);
      assert.match(db.prepare('SELECT vec_version() AS version').get().version, /^v\d+\./);
    } finally {
      db.close();
    }
  });
});

test('database disables semantic status when sqlite-vec is unavailable', () => {
  const originalLoad = Module._load;
  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === 'sqlite-vec') {
      throw new Error('sqlite-vec unavailable in test');
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    withTempDatabase(() => {
      const db = require('../database');
      try {
        assert.equal(db.isSemanticEnabled(), false);
      } finally {
        db.close();
      }
    });
  } finally {
    Module._load = originalLoad;
  }
});
