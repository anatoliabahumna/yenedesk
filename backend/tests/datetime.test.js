const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { formatRelative, parseUserDate } = require('../lib/datetime');

describe('parseUserDate', () => {
  const reference = new Date('2025-01-05T23:30:00.000Z'); // Sunday 6:30 PM in New York.
  const timezone = 'America/New_York';

  it('returns null for nil or unparseable input', () => {
    assert.equal(parseUserDate('', { reference, timezone }), null);
    assert.equal(parseUserDate(null, { reference, timezone }), null);
    assert.equal(parseUserDate('sometime-ish', { reference, timezone }), null);
  });

  it('parses today and tomorrow with local wall-clock times', () => {
    assert.equal(parseUserDate('today at 8pm', { reference, timezone }), '2025-01-06T01:00:00.000Z');
    assert.equal(parseUserDate('tomorrow 5pm', { reference, timezone }), '2025-01-06T22:00:00.000Z');
  });

  it('parses relative durations', () => {
    assert.equal(parseUserDate('in 2 hours', { reference, timezone }), '2025-01-06T01:30:00.000Z');
    assert.equal(parseUserDate('in 3 days', { reference, timezone }), '2025-01-08T23:30:00.000Z');
  });

  it('parses next weekdays and named dates', () => {
    assert.equal(parseUserDate('next monday at 9:15', { reference, timezone }), '2025-01-06T14:15:00.000Z');
    assert.equal(parseUserDate('dec 25', { reference, timezone }), '2025-12-25T05:00:00.000Z');
  });

  it('parses ISO-like and slash dates without treating date numbers as times', () => {
    assert.equal(parseUserDate('2025-01-07 09:30', { reference, timezone }), '2025-01-07T14:30:00.000Z');
    assert.equal(parseUserDate('1/7/2025 at 9:30', { reference, timezone }), '2025-01-07T14:30:00.000Z');
  });

  it('handles timezone-correct day boundaries', () => {
    const tokyoReference = new Date('2025-01-01T14:30:00.000Z'); // 11:30 PM in Tokyo.
    assert.equal(
      parseUserDate('tomorrow at 00:15', { reference: tokyoReference, timezone: 'Asia/Tokyo' }),
      '2025-01-01T15:15:00.000Z',
    );
  });
});

describe('formatRelative', () => {
  const reference = new Date('2025-01-08T15:00:00.000Z');
  const timezone = 'America/New_York';

  it('formats nearby dates in plain language', () => {
    assert.equal(formatRelative('2025-01-08T22:00:00.000Z', { reference, timezone }), 'today 5:00 PM');
    assert.equal(formatRelative('2025-01-09T14:00:00.000Z', { reference, timezone }), 'tomorrow 9:00 AM');
    assert.equal(formatRelative('2025-01-07T14:00:00.000Z', { reference, timezone }), 'yesterday 9:00 AM');
    assert.equal(formatRelative('2025-01-11T14:00:00.000Z', { reference, timezone }), 'in 3 days');
    assert.equal(formatRelative('2025-01-02T14:00:00.000Z', { reference, timezone }), 'last Thursday');
  });

  it('returns an empty string for invalid input', () => {
    assert.equal(formatRelative('', { reference, timezone }), '');
    assert.equal(formatRelative('not-a-date', { reference, timezone }), '');
  });
});
