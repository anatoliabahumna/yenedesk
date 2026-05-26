'use strict';

const DAY_INDEX = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};
const DAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
// Keep validated daily schedules inside JavaScript Date's practical range when
// nextOccurrence advances from an existing task date.
const MAX_DAILY_INTERVAL = 3660;

function parseTime(text) {
  if (text == null) return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text);
  if (!match) return undefined;
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

function parseRule(text) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim().toLowerCase();
  if (!trimmed) return null;

  const parts = trimmed.split('@');
  if (parts.length > 2) return null;

  const schedule = parts[0];
  const parsedTime = parts.length === 2 ? parseTime(parts[1]) : null;
  if (parsedTime === undefined) return null;

  let rule = null;

  if (schedule === 'daily' || schedule.startsWith('daily:')) {
    const intervalText = schedule === 'daily' ? '1' : schedule.slice('daily:'.length);
    if (!/^[1-9]\d*$/.test(intervalText)) return null;
    const interval = Number(intervalText);
    if (!Number.isSafeInteger(interval) || interval > MAX_DAILY_INTERVAL) return null;
    rule = { kind: 'daily', interval };
  } else if (schedule === 'weekdays') {
    rule = { kind: 'weekdays' };
  } else if (schedule.startsWith('weekly:')) {
    const dayTexts = schedule.slice('weekly:'.length).split(',');
    if (!dayTexts.length) return null;
    const seen = new Set();
    const days = [];
    for (const dayText of dayTexts) {
      if (!Object.prototype.hasOwnProperty.call(DAY_INDEX, dayText) || seen.has(dayText)) {
        return null;
      }
      seen.add(dayText);
      days.push(dayText);
    }
    rule = { kind: 'weekly', days };
  } else if (schedule.startsWith('monthly:')) {
    const dayText = schedule.slice('monthly:'.length);
    if (dayText === 'last') {
      rule = { kind: 'monthly', day: 'last' };
    } else if (/^[1-9]\d*$/.test(dayText)) {
      const day = Number(dayText);
      if (day > 31) return null;
      rule = { kind: 'monthly', day };
    } else {
      return null;
    }
  } else if (schedule.startsWith('yearly:')) {
    const match = /^yearly:(\d{1,2})-(\d{1,2})$/.exec(schedule);
    if (!match) return null;
    const month = Number(match[1]);
    const day = Number(match[2]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    if (day > daysInMonth(2024, month)) return null;
    rule = { kind: 'yearly', month, day };
  }

  if (!rule) return null;
  if (parsedTime) rule.time = parsedTime;

  return { rule, version: 1 };
}

function normalizeRule(value) {
  if (value && value.version === 1 && value.rule) return value.rule;
  return value || null;
}

function assertDate(value, name) {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new TypeError(`${name} must be a valid Date`);
  }
}

function getFormatter(timezone) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function toZonedParts(date, timezone) {
  const formatter = getFormatter(timezone);
  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = part.value;
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

function wallTimeMs(parts) {
  return Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour || 0,
    parts.minute || 0,
    parts.second || 0,
    0,
  );
}

function offsetAt(date, timezone) {
  return wallTimeMs(toZonedParts(date, timezone)) - date.getTime();
}

function sameWallMinute(left, right) {
  return (
    left.year === right.year &&
    left.month === right.month &&
    left.day === right.day &&
    left.hour === right.hour &&
    left.minute === right.minute
  );
}

function localToUtc(parts, timezone) {
  const wanted = {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour || 0,
    minute: parts.minute || 0,
    second: 0,
  };
  const wantedMs = wallTimeMs(wanted);
  let utc = new Date(wantedMs - offsetAt(new Date(wantedMs), timezone));

  for (let i = 0; i < 4; i += 1) {
    const next = new Date(wantedMs - offsetAt(utc, timezone));
    if (next.getTime() === utc.getTime()) break;
    utc = next;
  }

  if (sameWallMinute(toZonedParts(utc, timezone), wanted)) return utc;

  // If the requested local time is inside a DST gap, return the next valid
  // local minute in that timezone.
  const start = new Date(utc.getTime() - 3 * 60 * 60 * 1000);
  const end = new Date(utc.getTime() + 3 * 60 * 60 * 1000);
  for (let time = start.getTime(); time <= end.getTime(); time += 60 * 1000) {
    const candidate = new Date(time);
    const local = toZonedParts(candidate, timezone);
    if (wallTimeMs(local) >= wantedMs) return candidate;
  }

  return utc;
}

function dateOnlyMs(parts) {
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

function localDateFromMs(ms) {
  const date = new Date(ms);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

function addDaysLocal(parts, days) {
  return localDateFromMs(dateOnlyMs(parts) + days * 24 * 60 * 60 * 1000);
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function addMonthsLocal(parts, months) {
  const monthIndex = parts.month - 1 + months;
  const year = parts.year + Math.floor(monthIndex / 12);
  const month = ((monthIndex % 12) + 12) % 12 + 1;
  return { year, month, day: 1 };
}

function dayOfWeek(parts) {
  return new Date(dateOnlyMs(parts)).getUTCDay();
}

function withTime(parts, time) {
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: time.hour,
    minute: time.minute,
  };
}

function compareDate(a, b) {
  return dateOnlyMs(a) - dateOnlyMs(b);
}

function monthlyCandidate(base, rule) {
  const last = daysInMonth(base.year, base.month);
  return {
    year: base.year,
    month: base.month,
    day: rule.day === 'last' ? last : Math.min(rule.day, last),
  };
}

function yearlyCandidate(baseYear, rule) {
  const last = daysInMonth(baseYear, rule.month);
  return {
    year: baseYear,
    month: rule.month,
    day: Math.min(rule.day, last),
  };
}

function nextOccurrence(value, after, timezone = 'UTC') {
  const rule = normalizeRule(value);
  assertDate(after, 'after');
  if (!rule || !rule.kind) throw new TypeError('rule must be a parsed recurrence rule');

  const afterLocal = toZonedParts(after, timezone);
  const time = rule.time || { hour: afterLocal.hour, minute: afterLocal.minute };

  if (rule.kind === 'daily') {
    let candidate = { year: afterLocal.year, month: afterLocal.month, day: afterLocal.day };
    let result = localToUtc(withTime(candidate, time), timezone);
    while (result.getTime() <= after.getTime()) {
      candidate = addDaysLocal(candidate, rule.interval || 1);
      result = localToUtc(withTime(candidate, time), timezone);
    }
    return result;
  }

  if (rule.kind === 'weekdays' || rule.kind === 'weekly') {
    const wantedDays =
      rule.kind === 'weekdays' ? new Set([1, 2, 3, 4, 5]) : new Set(rule.days.map((day) => DAY_INDEX[day]));
    let candidate = { year: afterLocal.year, month: afterLocal.month, day: afterLocal.day };
    for (let i = 0; i < 370; i += 1) {
      const result = localToUtc(withTime(candidate, time), timezone);
      if (wantedDays.has(dayOfWeek(candidate)) && result.getTime() > after.getTime()) return result;
      candidate = addDaysLocal(candidate, 1);
    }
  }

  if (rule.kind === 'monthly') {
    let cursor = { year: afterLocal.year, month: afterLocal.month, day: 1 };
    for (let i = 0; i < 240; i += 1) {
      const candidate = monthlyCandidate(cursor, rule);
      const result = localToUtc(withTime(candidate, time), timezone);
      if (compareDate(candidate, afterLocal) >= 0 && result.getTime() > after.getTime()) return result;
      cursor = addMonthsLocal(cursor, 1);
    }
  }

  if (rule.kind === 'yearly') {
    for (let year = afterLocal.year; year < afterLocal.year + 200; year += 1) {
      const candidate = yearlyCandidate(year, rule);
      const result = localToUtc(withTime(candidate, time), timezone);
      if (result.getTime() > after.getTime()) return result;
    }
  }

  throw new Error('Unable to compute next occurrence');
}

function ordinal(value) {
  const mod100 = value % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${value}th`;
  const mod10 = value % 10;
  if (mod10 === 1) return `${value}st`;
  if (mod10 === 2) return `${value}nd`;
  if (mod10 === 3) return `${value}rd`;
  return `${value}th`;
}

function formatTime(time) {
  if (!time) return '';
  if (time.hour === 0 && time.minute === 0) return ' at midnight';
  if (time.hour === 12 && time.minute === 0) return ' at noon';
  const suffix = time.hour >= 12 ? 'PM' : 'AM';
  const hour = time.hour % 12 || 12;
  return ` at ${hour}:${String(time.minute).padStart(2, '0')} ${suffix}`;
}

function humanize(value) {
  const rule = normalizeRule(value);
  if (!rule || !rule.kind) return '';
  const suffix = formatTime(rule.time);

  if (rule.kind === 'daily') {
    return `${rule.interval === 1 ? 'Every day' : `Every ${rule.interval} days`}${suffix}`;
  }
  if (rule.kind === 'weekdays') return `Every weekday${suffix}`;
  if (rule.kind === 'weekly') {
    const days = rule.days.map((day) => DAY_NAMES[DAY_INDEX[day]]).join(', ');
    return `Every week on ${days}${suffix}`;
  }
  if (rule.kind === 'monthly') {
    return `${rule.day === 'last' ? 'On the last day of each month' : `On the ${ordinal(rule.day)} of each month`}${suffix}`;
  }
  if (rule.kind === 'yearly') return `Every year on ${MONTH_NAMES[rule.month - 1]} ${ordinal(rule.day)}${suffix}`;
  return '';
}

module.exports = {
  humanize,
  MAX_DAILY_INTERVAL,
  nextOccurrence,
  parseRule,
  _private: {
    addDaysLocal,
    daysInMonth,
    localToUtc,
    toZonedParts,
  },
};
