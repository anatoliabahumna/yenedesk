const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const migrationPath = path.resolve(__dirname, '../../supabase/migrations/20260527120000_p0_tenant_integrity_and_role.sql');
const migration = fs.readFileSync(migrationPath, 'utf8');
const allMigrations = fs.readdirSync(path.resolve(__dirname, '../../supabase/migrations'))
  .filter((name) => name.endsWith('.sql'))
  .map((name) => fs.readFileSync(path.resolve(__dirname, '../../supabase/migrations', name), 'utf8'))
  .join('\n');

test('P0 migration makes yenedesk_api a safe LOGIN role', () => {
  assert.match(migration, /alter role yenedesk_api\s+with login/i);
  assert.match(migration, /nosuperuser/i);
  assert.match(migration, /nobypassrls/i);
  assert.doesNotMatch(migration, /create role yenedesk_api nologin/i);
});

test('P0 migration tenant-scopes required related foreign keys', () => {
  for (const expected of [
    'note_tags_owner_note_fkey',
    'note_revisions_owner_note_fkey',
    'notes_vec_meta_owner_note_fkey',
    'tasks_owner_parent_fkey',
    'ai_messages_owner_conversation_fkey',
    'ai_messages_owner_ingestion_fkey',
    'finance_transactions_owner_category_fkey',
    'finance_transactions_owner_import_batch_fkey',
    'finance_budgets_owner_category_fkey',
    'finance_recurring_owner_category_fkey',
    'meal_plans_owner_recipe_fkey',
  ]) {
    assert.match(migration, new RegExp(`constraint\\s+${expected}[\\s\\S]*foreign key \\(owner_id,`, 'i'));
    assert.match(migration, new RegExp(`drop constraint if exists\\s+${expected}`, 'i'));
  }
});

test('P0 migration covers tenant-scoped foreign keys with indexes', () => {
  for (const expected of [
    'idx_notes_vec_meta_owner_note',
    'idx_tasks_owner_parent',
    'idx_ai_messages_owner_ingestion',
    'idx_finance_transactions_owner_category',
    'idx_finance_transactions_owner_import_batch',
    'idx_finance_recurring_owner_category',
    'idx_meal_plans_owner_recipe',
  ]) {
    assert.match(migration, new RegExp(`create index if not exists\\s+${expected}`, 'i'));
  }
});

test('P0 migration fail-fast checks existing cross-owner related IDs', () => {
  for (const expected of [
    'note_tags has orphaned or cross-owner note_id values',
    'tasks has orphaned or cross-owner parent_task_id values',
    'ai_messages has orphaned or cross-owner conversation_id values',
    'finance_transactions has orphaned or cross-owner category_id values',
    'finance_budgets has orphaned or cross-owner category_id values',
    'finance_recurring has orphaned or cross-owner category_id values',
    'meal_plans has orphaned or cross-owner recipe_id values',
  ]) {
    assert.match(migration, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
});

test('P0 migration adds applying state and two-owner RLS readiness probes', () => {
  assert.match(migration, /'applying'/);
  assert.match(migration, /create table if not exists public\.rls_readiness_probes/i);
  assert.match(migration, /'owner-a'/);
  assert.match(migration, /'owner-b'/);
});

test('migrations do not expose user_secrets through security definer helper functions', () => {
  assert.doesNotMatch(allMigrations, /create\s+or\s+replace\s+function\s+private\.get_telegram_secret_by_chat_id/i);
  assert.doesNotMatch(allMigrations, /returns\s+table\s*\([^)]*ciphertext/is);
  assert.doesNotMatch(allMigrations, /security\s+definer[\s\S]{0,600}public\.user_secrets/i);
  assert.match(allMigrations, /get_telegram_binding_owner_by_chat_id/i);
});

test('migrations add deleted-account tombstones for immediate app-layer token blocking', () => {
  assert.match(allMigrations, /create table if not exists public\.deleted_accounts/i);
  assert.match(allMigrations, /owner_id uuid primary key/i);
  assert.match(allMigrations, /deleted_accounts backend owned rows/i);
  assert.match(allMigrations, /grant select, insert, update on public\.deleted_accounts to yenedesk_api/i);
});

test('migrations revoke direct PostgREST grants from backend-owned workflow tables', () => {
  const grantMigration = fs.readFileSync(
    path.resolve(__dirname, '../../supabase/migrations/20260528130000_revoke_backend_owned_postgrest_grants.sql'),
    'utf8',
  );
  for (const table of [
    'telegram_bindings',
    'telegram_bind_codes',
    'message_ingestions',
    'ai_calls',
    'ai_conversations',
    'ai_messages',
    'user_secrets',
    'scheduler_runs',
    'app_settings',
  ]) {
    assert.match(grantMigration, new RegExp(`public\\.${table}`, 'i'));
  }
  assert.match(grantMigration, /revoke all privileges[\s\S]*from anon,\s*authenticated/i);
});
