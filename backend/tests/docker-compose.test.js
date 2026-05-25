const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const composePath = path.resolve(__dirname, '../../docker-compose.yml');

test('docker compose publishes local services on loopback host ports', () => {
  const compose = fs.readFileSync(composePath, 'utf8');

  assert.match(compose, /-\s+"127\.0\.0\.1:3010:3010"/);
  assert.match(compose, /-\s+"127\.0\.0\.1:3020:3020"/);
  assert.match(compose, /-\s+"127\.0\.0\.1:8080:80"/);
  assert.match(compose, /YENEDESK_ADMIN_SETUP_TOKEN:\s+\$\{YENEDESK_ADMIN_SETUP_TOKEN:-\}/);
  assert.doesNotMatch(compose, /-\s+"3010:3010"/);
  assert.doesNotMatch(compose, /-\s+"3020:3020"/);
});
