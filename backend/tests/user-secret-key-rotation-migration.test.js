const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const migrationPath = path.resolve(__dirname, '../../supabase/migrations/20260527161000_user_secret_key_rotation.sql');
const migration = fs.readFileSync(migrationPath, 'utf8');

test('user secret key rotation migration requires key_id for future writes', () => {
  assert.match(migration, /alter table public\.user_secrets/i);
  assert.match(migration, /user_secrets_ciphertext_key_id_check/i);
  assert.match(migration, /ciphertext \? 'key_id'/i);
  assert.match(migration, /not valid/i);
});

test('user secret key rotation migration supports key-id metrics', () => {
  assert.match(migration, /idx_user_secrets_ciphertext_key_id/i);
  assert.match(migration, /ciphertext->>'key_id'/i);
});
