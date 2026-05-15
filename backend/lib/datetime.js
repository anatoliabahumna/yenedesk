'use strict';

const { _private } = require('./recurrence');

const WEEKDAY_INDEX = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

function optionalChrono() {
  try {
    return require('chrono-node');
  } catch {
    return null;
  }
}

function parseTime(text) {
  if (!text) return null;
  const timePattern =
    /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b|\bat\s+(\d{1,2})(?::(\d{2}))?\b|\b(\d{1,2}):(\d{2})\b/gi;
  let match;
  while ((match = timePattern.exec(text))) {
    let hour = Number(match[1] || match[4] || match[6]);
    const minute = Number(match[2] || match[5] || match[7] || 0);
    const meridiem = match[3] ? match[3].toLowerCase() : null;
    if (minute > 59 || hour > 23) continue;
    if (meridiem) {
      if (hour < 1 || hour > 12) continue;
      if (meridiem === 'pm' && hour !== 12) hour += 12;
      if (meridiem === 'am' && hour === 12) hour = 0;
    }
    return { hour, minute };
  }
  return null;
}

function localDateParts(date, timezone) {
  const parts = _private.toZonedParts(date, timezone);
  return { year: parts.year, month: parts.month, day: parts.day };
}

function parseUserDate(input, options = {}) {
  if (input == null || String(input).trim() === '') return null;

  const timezone = options.timezone || 'UTC';
  const reference = options.reference instanceof Date ? options.reference : new Date();
  const text = String(input).trim();
  const chrono = optionalChrono();

  if (chrono && typeof chrono.parseDate === 'function') {
    const parsed = chrono.parseDate(text, reference, { timezone });
    if (parsed instanceof Date && !Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }

  const lower = text.toLowerCase();
  const explicitTime = parseTime(lower);
  const time = explicitTime || { hour: 0, minute: 0 };
  let dateParts = localDateParts(reference, timezone);

  if (/\btomorrow\b/.test(lower)) {
    dateParts = _private.addDaysLocal(dateParts, 1);
  } else if (/\byesterday\b/.test(lower)) {
    dateParts = _private.addDaysLocal(dateParts, -1);
  } else if (/\btoday\b/.test(lower)) {
    // Keep the reference local date.
  } else {
    const relative = /\bin\s+(\d+)\s+(hour|hours|day|days|week|weeks)\b/.exec(lower);
    if (relative) {
      const amount = Number(relative[1]);
      const unit = relative[2];
      if (unit.startsWith('hour')) {
        return new Date(reference.getTime() + amount * 60 * 60 * 1000).toISOString();
      }
      dateParts = _private.addDaysLocal(dateParts, amount * (unit.startsWith('week') ? 7 : 1));
      if (!explicitTime) {
        const referenceParts = _private.toZonedParts(reference, timezone);
        return _private
          .localToUtc(
            { ...dateParts, hour: referenceParts.hour, minute: referenceParts.minute },
            timezone,
          )
          .toISOString();
      }
    } else {
      const nextWeekday = /\bnext\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.exec(lower);
      if (nextWeekday) {
        const target = WEEKDAY_INDEX[nextWeekday[1]];
        const current = new Date(Date.UTC(dateParts.year, dateParts.month - 1, dateParts.day)).getUTCDay();
        const delta = ((target - current + 7) % 7) || 7;
        dateParts = _private.addDaysLocal(dateParts, delta);
      } else {
        const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(lower);
        const slash = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/.exec(lower);
        const named = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?\b/.exec(lower);
        if (iso) {
          dateParts = { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) };
        } else if (slash) {
          const year = slash[3]
            ? Number(slash[3].length === 2 ? `20${slash[3]}` : slash[3])
            : dateParts.year;
          dateParts = { year, month: Number(slash[1]), day: Number(slash[2]) };
        } else if (named) {
          const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
          dateParts = {
            year: named[3] ? Number(named[3]) : dateParts.year,
            month: monthNames.indexOf(named[1] === 'sept' ? 'sep' : named[1]) + 1,
            day: Number(named[2]),
          };
        } else {
          return null;
        }
      }
    }
  }

  if (
    dateParts.month < 1 ||
    dateParts.month > 12 ||
    dateParts.day < 1 ||
    dateParts.day > _private.daysInMonth(dateParts.year, dateParts.month)
  ) {
    return null;
  }

  return _private
    .localToUtc({ ...dateParts, hour: time.hour, minute: time.minute }, timezone)
    .toISOString();
}

function localDateMs(parts) {
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

function formatClock(date, timezone, locale) {
  return new Intl.DateTimeFormat(locale || 'en', {
    timeZone: timezone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function formatRelative(iso, options = {}) {
  if (!iso) return '';
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return '';

  const timezone = options.timezone || 'UTC';
  const locale = options.locale || 'en';
  const reference = options.reference instanceof Date ? options.reference : new Date();
  const targetParts = localDateParts(target, timezone);
  const referenceParts = localDateParts(reference, timezone);
  const diffDays = Math.round((localDateMs(targetParts) - localDateMs(referenceParts)) / 86400000);
  const clock = formatClock(target, timezone, locale);

  if (diffDays === 0) return `today ${clock}`;
  if (diffDays === 1) return `tomorrow ${clock}`;
  if (diffDays === -1) return `yesterday ${clock}`;
  if (diffDays > 1 && diffDays <= 6) return `in ${diffDays} days`;
  if (diffDays < -1 && diffDays >= -6) {
    return `last ${new Intl.DateTimeFormat(locale, { timeZone: timezone, weekday: 'long' }).format(target)}`;
  }
  if (diffDays > 0) return `in ${diffDays} days`;
  return `${Math.abs(diffDays)} days ago`;
}

module.exports = { formatRelative, parseUserDate };
