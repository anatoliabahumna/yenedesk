const test = require('node:test');
const assert = require('node:assert/strict');

const { ALLOWED_TAGS } = require('../lib/sanitize');

// Policy mirror for frontend/src/lib/sanitize.js. This intentional duplicate
// makes backend/frontend rich-text allowlist drift fail in tests.
const EXPECTED_ALLOWED_TAGS = [
  'blockquote',
  'br',
  'code',
  'em',
  'h1',
  'h2',
  'hr',
  'li',
  'ol',
  'p',
  'pre',
  's',
  'strong',
  'u',
  'ul',
];

test('backend rich-text sanitizer allowlist matches the documented policy', () => {
  assert.deepEqual(ALLOWED_TAGS, EXPECTED_ALLOWED_TAGS);
});
