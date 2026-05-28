const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '../..');

function read(relPath) {
  return fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
}

test('frontend shell avoids inline scripts required by production CSP', () => {
  const index = read('frontend/index.html');

  assert.match(index, /<script src="\/theme-init\.js"><\/script>/);
  assert.match(index, /<script src="\/env\.js"><\/script>/);
  assert.doesNotMatch(index, /<script(?![^>]*\bsrc=)[^>]*>/i);
});

test('service worker never precaches runtime env.js', () => {
  const config = read('frontend/vite.config.js');

  assert.match(config, /globIgnores:\s*\[[^\]]*'\*\*\/env\.js'/);
  assert.match(config, /url\.pathname === '\/env\.js'/);
  assert.match(config, /handler:\s*'NetworkOnly'/);
});

test('cloud runtime config advertises disabled beta-only feature controls', () => {
  const server = read('backend/server.js');

  assert.match(server, /features:\s*{/);
  assert.match(server, /recurrence:\s*!USE_POSTGRES_DATA/);
  assert.match(server, /weather:\s*!USE_POSTGRES_DATA/);
});
