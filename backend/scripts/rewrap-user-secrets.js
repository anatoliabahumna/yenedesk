#!/usr/bin/env node

const { getSecretKeyCounts, rewrapSecretsToActiveKey } = require('../lib/cloud-secrets');

async function main() {
  const before = await getSecretKeyCounts();
  const result = await rewrapSecretsToActiveKey({
    limit: Number(process.env.USER_SECRETS_REWRAP_LIMIT || 500),
  });
  const after = await getSecretKeyCounts();

  console.log(JSON.stringify({
    activeKeyId: result.activeKeyId,
    scanned: result.scanned,
    rewrapped: result.rewrapped,
    before,
    after,
  }, null, 2));
}

main().catch((error) => {
  console.error(error?.message || 'Failed to rewrap user secrets.');
  process.exit(1);
});
