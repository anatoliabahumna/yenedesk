const test = require('node:test');
const assert = require('node:assert/strict');

const OLD_KEY = '1111111111111111111111111111111111111111111111111111111111111111';
const NEW_KEY = '2222222222222222222222222222222222222222222222222222222222222222';

function withEnv(values, fn) {
  const original = {
    NODE_ENV: process.env.NODE_ENV,
    USER_SECRETS_ENCRYPTION_KEY: process.env.USER_SECRETS_ENCRYPTION_KEY,
    USER_SECRETS_ENCRYPTION_KEY_ID: process.env.USER_SECRETS_ENCRYPTION_KEY_ID,
    USER_SECRETS_ENCRYPTION_KEYS: process.env.USER_SECRETS_ENCRYPTION_KEYS,
    USER_SECRETS_DECRYPTION_KEYS: process.env.USER_SECRETS_DECRYPTION_KEYS,
  };
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }

  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const [key, value] of Object.entries(original)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });
}

test('old-key cloud secrets remain readable after the active key changes', async () => {
  const { decryptJson, encryptJson } = require('../lib/cloud-secrets');

  await withEnv({
    NODE_ENV: 'test',
    USER_SECRETS_ENCRYPTION_KEY_ID: 'v1',
    USER_SECRETS_ENCRYPTION_KEY: OLD_KEY,
    USER_SECRETS_ENCRYPTION_KEYS: '',
  }, async () => {
    const envelope = encryptJson({ apiKey: 'old-secret', model: 'gpt-test' });
    assert.equal(envelope.key_id, 'v1');

    await withEnv({
      NODE_ENV: 'test',
      USER_SECRETS_ENCRYPTION_KEY_ID: 'v2',
      USER_SECRETS_ENCRYPTION_KEY: NEW_KEY,
      USER_SECRETS_ENCRYPTION_KEYS: `v1=${OLD_KEY}`,
    }, async () => {
      assert.deepEqual(decryptJson(envelope), {
        apiKey: 'old-secret',
        model: 'gpt-test',
      });
    });
  });
});

test('legacy cloud envelopes without key_id can decrypt during the dual-read window', async () => {
  const { decryptJson, encryptJson } = require('../lib/cloud-secrets');

  await withEnv({
    NODE_ENV: 'test',
    USER_SECRETS_ENCRYPTION_KEY_ID: 'v1',
    USER_SECRETS_ENCRYPTION_KEY: OLD_KEY,
    USER_SECRETS_ENCRYPTION_KEYS: '',
  }, async () => {
    const envelope = encryptJson({ botToken: 'old-token' });
    delete envelope.key_id;

    await withEnv({
      NODE_ENV: 'test',
      USER_SECRETS_ENCRYPTION_KEY_ID: 'v2',
      USER_SECRETS_ENCRYPTION_KEY: NEW_KEY,
      USER_SECRETS_ENCRYPTION_KEYS: `v1=${OLD_KEY}`,
    }, async () => {
      assert.deepEqual(decryptJson(envelope), { botToken: 'old-token' });
    });
  });
});

test('new cloud secret writes use the active key id', async () => {
  const { saveSecret } = require('../lib/cloud-secrets');
  let savedEnvelope;
  const client = {
    async query(_sql, params) {
      savedEnvelope = JSON.parse(params[2]);
      return { rows: [] };
    },
  };

  await withEnv({
    NODE_ENV: 'test',
    USER_SECRETS_ENCRYPTION_KEY_ID: 'v2',
    USER_SECRETS_ENCRYPTION_KEY: NEW_KEY,
    USER_SECRETS_ENCRYPTION_KEYS: `v1=${OLD_KEY}`,
  }, async () => {
    await saveSecret('00000000-0000-4000-8000-000000000001', 'ai', {
      apiKey: 'new-secret',
      model: 'gpt-test',
    }, client);

    assert.equal(savedEnvelope.key_id, 'v2');
    assert.equal(savedEnvelope.alg, 'aes-256-gcm');
    assert.equal(savedEnvelope.apiKey, undefined);
  });
});

test('rewrap migrates old-key cloud secrets to the active key', async () => {
  const { decryptJson, encryptJson, rewrapSecretsToActiveKey } = require('../lib/cloud-secrets');
  let oldEnvelope;

  await withEnv({
    NODE_ENV: 'test',
    USER_SECRETS_ENCRYPTION_KEY_ID: 'v1',
    USER_SECRETS_ENCRYPTION_KEY: OLD_KEY,
    USER_SECRETS_ENCRYPTION_KEYS: '',
  }, async () => {
    oldEnvelope = encryptJson({ apiKey: 'rotate-me', model: 'gpt-test' });
  });

  let updatedEnvelope;
  const client = {
    async query(sql, params) {
      if (/select owner_id, namespace, ciphertext/i.test(sql)) {
        return {
          rows: [{
            owner_id: '00000000-0000-4000-8000-000000000001',
            namespace: 'ai',
            ciphertext: oldEnvelope,
          }],
        };
      }
      if (/update public\.user_secrets/i.test(sql)) {
        updatedEnvelope = JSON.parse(params[2]);
        assert.deepEqual(JSON.parse(params[3]), oldEnvelope);
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
  };

  await withEnv({
    NODE_ENV: 'test',
    USER_SECRETS_ENCRYPTION_KEY_ID: 'v2',
    USER_SECRETS_ENCRYPTION_KEY: NEW_KEY,
    USER_SECRETS_ENCRYPTION_KEYS: `v1=${OLD_KEY}`,
  }, async () => {
    const result = await rewrapSecretsToActiveKey({ client });

    assert.deepEqual(result, {
      activeKeyId: 'v2',
      scanned: 1,
      rewrapped: 1,
    });
    assert.equal(updatedEnvelope.key_id, 'v2');
  });

  await withEnv({
    NODE_ENV: 'test',
    USER_SECRETS_ENCRYPTION_KEY_ID: 'v2',
    USER_SECRETS_ENCRYPTION_KEY: NEW_KEY,
    USER_SECRETS_ENCRYPTION_KEYS: '',
  }, async () => {
    assert.deepEqual(decryptJson(updatedEnvelope), {
      apiKey: 'rotate-me',
      model: 'gpt-test',
    });
  });
});
