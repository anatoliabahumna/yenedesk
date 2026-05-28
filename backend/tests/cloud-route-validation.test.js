const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const cloudRoute = fs.readFileSync(path.resolve(__dirname, '../routes/cloud.js'), 'utf8');

function routeBlock(method, pathLiteral) {
  const needle = `router.${method}('${pathLiteral}'`;
  const start = cloudRoute.indexOf(needle);
  assert.notEqual(start, -1, `${needle} not found`);
  const nextRoute = cloudRoute.indexOf('\nrouter.', start + needle.length);
  return cloudRoute.slice(start, nextRoute === -1 ? cloudRoute.length : nextRoute);
}

test('cloud finance transaction create validates category and import batch ownership before insert', () => {
  const block = routeBlock('post', '/finance/transactions');
  const categoryValidation = block.indexOf('assertOwnedFinanceCategory');
  const importValidation = block.indexOf('assertOwnedFinanceImportBatch');
  const insert = block.indexOf('insert into public.finance_transactions');

  assert.ok(categoryValidation !== -1 && categoryValidation < insert);
  assert.ok(importValidation !== -1 && importValidation < insert);
});

test('cloud meal plan routes validate recipe ownership before insert or update', () => {
  for (const [method, route] of [['post', '/meal/plans'], ['patch', '/meal/plans/:id']]) {
    const block = routeBlock(method, route);
    const validation = block.indexOf('assertOwnedMealRecipe');
    const mutation = Math.max(
      block.indexOf('insert into public.meal_plans'),
      block.indexOf('update public.meal_plans'),
    );
    assert.ok(validation !== -1 && validation < mutation);
  }
});

test('cloud Telegram webhook checks identity rate limit before AI or ingestion actions', () => {
  const block = routeBlock('post', '/integrations/telegram/webhook');
  const identityLimit = block.indexOf('checkTelegramUpdateRateLimit');
  const messageHandler = block.indexOf('handleTelegramMessage');
  const callbackHandler = block.indexOf('handleTelegramCallback');

  assert.ok(identityLimit !== -1 && identityLimit < messageHandler);
  assert.ok(identityLimit !== -1 && identityLimit < callbackHandler);
  assert.match(block, /event: 'telegram_webhook_auth_failed'/);
  assert.match(block, /missing_configured_secret/);
  assert.match(block, /missing_request_secret/);
  assert.match(block, /invalid_secret/);
});

test('cloud recurring finance routes fail with explicit cloud-beta unavailable response', () => {
  for (const [method, route] of [
    ['get', '/finance/recurring'],
    ['post', '/finance/recurring'],
    ['patch', '/finance/recurring/:id'],
    ['delete', '/finance/recurring/:id'],
  ]) {
    const block = routeBlock(method, route);
    assert.match(block, /cloudBetaUnavailable\(res, 'Recurring transactions'\)/);
    assert.doesNotMatch(block, /insert into public\.finance_recurring|update public\.finance_recurring|delete from public\.finance_recurring/);
  }
});

test('cloud weather routes fail with explicit cloud-beta unavailable response', () => {
  for (const [method, route] of [
    ['get', '/dashboard/weather-location'],
    ['put', '/dashboard/weather-location'],
    ['get', '/dashboard/weather-search'],
  ]) {
    const block = routeBlock(method, route);
    assert.match(block, /cloudBetaUnavailable\(res, 'Dashboard weather'\)/);
  }
});

test('cloud export and account deletion routes call owner-scoped helpers', () => {
  assert.match(cloudRoute, /router\.use\(rejectDeletedAccount\)/);
  assert.match(cloudRoute, /isAccountDeleted\(ownerId\)/);
  assert.match(cloudRoute, /Account has been deleted/);

  const exportBlock = routeBlock('get', '/export');
  assert.match(exportBlock, /exportOwnerData\(ownerId\)/);
  assert.doesNotMatch(exportBlock, /410/);

  const accountDeleteBlock = routeBlock('delete', '/account');
  assert.match(accountDeleteBlock, /deleteOwnerData\(requireOwner\(req\)\)/);
  assert.doesNotMatch(accountDeleteBlock, /service_role|auth\.users/);
});

test('cloud AI SSE route preserves no-store cache control', () => {
  const block = routeBlock('post', '/ai/ask');
  assert.match(block, /'Cache-Control': 'no-store, no-cache, no-transform'/);
  assert.doesNotMatch(block, /'Cache-Control': 'no-cache, no-transform'/);
});
