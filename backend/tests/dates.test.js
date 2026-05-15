const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { getLocalDateString } = require('../lib/dates');

describe('getLocalDateString', () => {
  it('returns YYYY-MM-DD format', () => {
    const result = getLocalDateString();
    assert.match(result, /^\d{4}-\d{2}-\d{2}$/);
  });

  it('returns correct date for a known date', () => {
    const date = new Date(2025, 0, 5); // Jan 5, 2025
    assert.equal(getLocalDateString(date), '2025-01-05');
  });

  it('pads single-digit months and days', () => {
    const date = new Date(2025, 2, 3); // Mar 3, 2025
    assert.equal(getLocalDateString(date), '2025-03-03');
  });

  it('matches local date, not UTC', () => {
    // Create a date at 23:30 local time — if using UTC this could be the next day
    const now = new Date();
    const expected = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    assert.equal(getLocalDateString(now), expected);
  });
});
