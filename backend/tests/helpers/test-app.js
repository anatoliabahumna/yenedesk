const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { inject } = require('light-my-request');

const backendRoot = path.resolve(__dirname, '../..');

function clearBackendModuleCache() {
  for (const cacheKey of Object.keys(require.cache)) {
    if (cacheKey.startsWith(backendRoot) && !cacheKey.includes(`${path.sep}tests${path.sep}`)) {
      delete require.cache[cacheKey];
    }
  }
}

function createTestApp({ env = {} } = {}) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yenedesk-backend-test-'));
  const dbPath = path.join(tempDir, 'database.db');
  const logDir = path.join(tempDir, 'logs');
  const envUpdates = {
    DATABASE_PATH: dbPath,
    LOG_DIR: logDir,
    NODE_ENV: 'test',
    API_KEY: '',
    YENEDESK_DEV_AUTH_BYPASS: '1',
    ...env,
  };
  const previousEnv = new Map();

  for (const [key, value] of Object.entries(envUpdates)) {
    previousEnv.set(key, Object.prototype.hasOwnProperty.call(process.env, key) ? process.env[key] : undefined);

    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = String(value);
    }
  }

  clearBackendModuleCache();

  const app = require('../../server');
  const db = require('../../database');

  return {
    app,
    db,
    request: createRequestHelper(app),
    cleanup() {
      try {
        db.close();
      } catch {
        // Ignore close races during cleanup.
      }

      clearBackendModuleCache();

      for (const [key, value] of previousEnv.entries()) {
        if (value === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = value;
        }
      }

      fs.rmSync(tempDir, { recursive: true, force: true });
    },
  };
}

async function performRequest(app, method, url, { body, headers = {} } = {}) {
  const hasJsonBody = body !== undefined;
  const response = await inject(app, {
    method,
    url,
    headers: hasJsonBody
      ? {
          'content-type': 'application/json',
          ...headers,
        }
      : headers,
    payload: hasJsonBody ? JSON.stringify(body) : undefined,
  });

  let parsedBody = null;
  if (response.body) {
    const contentType = String(response.headers['content-type'] || '');
    if (contentType.includes('application/json')) {
      parsedBody = JSON.parse(response.body);
    } else {
      parsedBody = response.body;
    }
  }

  return {
    status: response.statusCode,
    body: parsedBody,
    headers: response.headers,
    text: response.body,
  };
}

function createRequestHelper(app) {
  return {
    delete(url, options) {
      return performRequest(app, 'DELETE', url, options);
    },
    get(url, options) {
      return performRequest(app, 'GET', url, options);
    },
    patch(url, options) {
      return performRequest(app, 'PATCH', url, options);
    },
    post(url, options) {
      return performRequest(app, 'POST', url, options);
    },
    put(url, options) {
      return performRequest(app, 'PUT', url, options);
    },
  };
}

function getSavedSettingValue(db, key) {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  return row ? row.value : null;
}

module.exports = {
  createTestApp,
  getSavedSettingValue,
};
