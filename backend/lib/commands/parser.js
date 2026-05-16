const { parseUserDate } = require('../datetime');

const ROUTES = {
  today: '/',
  tasks: '/tasks',
  task: '/tasks',
  inbox: '/inbox',
  notes: '/notes',
  note: '/notes',
  finance: '/finance',
  fitness: '/fitness',
  meals: '/meals',
  meal: '/meals',
  review: '/review',
  settings: '/settings',
};

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const SHORT_WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function isoDate(value) {
  return value ? String(value).slice(0, 10) : null;
}

function parseCommandDate(text, options = {}) {
  const reference = options.reference instanceof Date ? options.reference : new Date();
  const timezone = options.timezone || process.env.TZ || 'UTC';
  const lower = String(text || '').toLowerCase();
  const datePhrases = ['today', 'tomorrow', 'yesterday'];

  for (const phrase of datePhrases) {
    if (new RegExp(`\\b${phrase}\\b`).test(lower)) {
      return { phrase, date: isoDate(parseUserDate(phrase, { reference, timezone })) };
    }
  }

  const nextWeekday = /\bnext\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|wed|thu|fri|sat)\b/.exec(lower);
  if (nextWeekday) {
    const phrase = `next ${nextWeekday[1]}`;
    return { phrase, date: isoDate(parseUserDate(phrase, { reference, timezone })) };
  }

  const weekday = /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|wed|thu|fri|sat)\b/.exec(lower);
  if (weekday) {
    const day = weekday[1];
    const expanded = WEEKDAYS.includes(day) ? day : WEEKDAYS[SHORT_WEEKDAYS.indexOf(day)];
    return { phrase: day, date: isoDate(parseUserDate(`next ${expanded}`, { reference, timezone })) };
  }

  const explicit = /(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:,?\s+\d{4})?)/i.exec(text);
  if (explicit) {
    return { phrase: explicit[1], date: isoDate(parseUserDate(explicit[1], { reference, timezone })) };
  }

  return { phrase: null, date: null };
}

function stripDatePhrase(text, phrase) {
  if (!phrase) return text;
  return String(text).replace(new RegExp(`\\b${phrase.replace(/\s+/g, '\\s+')}\\b`, 'i'), '').replace(/\s+/g, ' ').trim();
}

function parseAmount(text) {
  const match = /(?:\$|usd\s*)?(\d+(?:\.\d{1,2})?)/i.exec(text);
  return match ? Number(match[1]) : null;
}

function stripAmount(text) {
  return String(text || '').replace(/(?:\$|usd\s*)?\d+(?:\.\d{1,2})?/i, '').replace(/\s+/g, ' ').trim();
}

function cleanTaskText(text) {
  return String(text)
    .replace(/^(add\s+task|task|todo|remind\s+me\s+to)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function previewResponse({ intent, confidence = 'high', badges = [], draft = {}, needsConfirmation = false, route = null }) {
  return {
    intent,
    confidence,
    badges,
    draft,
    needsConfirmation,
    route,
  };
}

function inferTransactionCategory(text, fallback = 'General') {
  const cleaned = String(text || '')
    .replace(/^(buy|bought|purchase|purchased|pay|paid|get|got|order|ordered)\s+/i, '')
    .replace(/^(on|for)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned || fallback;
}

function parseCommand(text, options = {}) {
  const raw = String(text || '').trim();
  if (!raw) return null;

  const lower = raw.toLowerCase();
  const navigation = /^go\s+([a-z]+)$/.exec(lower);
  if (navigation && ROUTES[navigation[1]]) {
    return previewResponse({
      intent: 'navigation',
      badges: ['Navigate', navigation[1]],
      draft: { navigation: { route: ROUTES[navigation[1]] } },
      route: ROUTES[navigation[1]],
      needsConfirmation: false,
    });
  }

  const theme = /^theme\s+(light|dark|system)$/.exec(lower);
  if (theme) {
    return previewResponse({
      intent: 'setting',
      badges: ['Appearance', theme[1]],
      draft: { setting: { theme: theme[1] } },
      needsConfirmation: false,
    });
  }

  const density = /^density\s+(compact|cozy|comfortable)$/.exec(lower);
  if (density) {
    return previewResponse({
      intent: 'setting',
      badges: ['Density', density[1]],
      draft: { setting: { density: density[1] } },
      needsConfirmation: false,
    });
  }

  if (/^note\s+/i.test(raw)) {
    const content = raw.replace(/^note\s+/i, '').trim();
    if (!content) return null;
    return previewResponse({
      intent: 'note',
      badges: ['Note'],
      draft: { note: { title: content.slice(0, 80), content, kind: 'note' } },
      needsConfirmation: false,
    });
  }

  if (/^journal\s+/i.test(raw)) {
    const content = raw.replace(/^journal\s+/i, '').trim();
    if (!content) return null;
    return previewResponse({
      intent: 'journal',
      badges: ['Journal'],
      draft: { note: { title: content.slice(0, 80), content, kind: 'journal' } },
      needsConfirmation: false,
    });
  }

  if (/^(spend|expense|income)\b/i.test(raw)) {
    const kind = /^income\b/i.test(raw) ? 'income' : 'expense';
    const amount = parseAmount(raw);
    const parsedDate = parseCommandDate(raw, options);
    const withoutVerb = raw.replace(/^(spend|expense|income)\s+/i, '');
    const withoutAmount = withoutVerb.replace(/(?:\$|usd\s*)?\d+(?:\.\d{1,2})?/i, '');
    const withoutDate = stripDatePhrase(withoutAmount, parsedDate.phrase);
    const category = withoutDate.replace(/^on\s+/i, '').trim() || (kind === 'income' ? 'Income' : 'General');

    if (!amount) return null;

    return previewResponse({
      intent: 'finance',
      badges: [kind === 'income' ? 'Income' : 'Expense', `$${amount}`, category, parsedDate.date ? `Date: ${parsedDate.date}` : 'Date: today'],
      draft: {
        transaction: {
          kind,
          amount,
          category,
          date: parsedDate.date,
          note: category,
        },
      },
      needsConfirmation: true,
    });
  }

  const hasInlineMoney = /(?:\$|usd\s*)\d+(?:\.\d{1,2})?/i.test(raw);
  const inlineAmount = hasInlineMoney ? parseAmount(raw) : null;
  if (inlineAmount) {
    const parsedDate = parseCommandDate(raw, options);
    const withoutAmount = stripAmount(raw);
    const withoutDate = stripDatePhrase(withoutAmount, parsedDate.phrase);
    const taskContent = cleanTaskText(withoutDate);
    const category = inferTransactionCategory(taskContent);

    if (taskContent.length < 2 || /^[^\w]+$/.test(taskContent)) return null;

    return previewResponse({
      intent: 'multi',
      confidence: 'medium',
      badges: ['Task', 'Expense', `$${inlineAmount}`, category, parsedDate.date ? `Date: ${parsedDate.date}` : 'Date: today'],
      draft: {
        task: {
          content: taskContent,
          type: 'general',
          due_date: parsedDate.date,
        },
        transaction: {
          kind: 'expense',
          amount: inlineAmount,
          category,
          date: parsedDate.date,
          note: taskContent,
        },
      },
      needsConfirmation: true,
    });
  }

  if (/^workout\s+/i.test(raw)) {
    const parsedDate = parseCommandDate(raw, options);
    const durationMatch = /\b(\d+)\s*(m|min|mins|minutes)\b/i.exec(raw);
    const duration = durationMatch ? Number(durationMatch[1]) : 0;
    const type = stripDatePhrase(raw.replace(/^workout\s+/i, '').replace(/\b\d+\s*(m|min|mins|minutes)\b/i, ''), parsedDate.phrase) || 'General';

    return previewResponse({
      intent: 'fitness',
      badges: ['Workout', type, `${duration}m`, parsedDate.date ? `Date: ${parsedDate.date}` : 'Date: today'],
      draft: {
        workout: {
          type,
          duration_minutes: duration,
          date: parsedDate.date,
        },
      },
      needsConfirmation: false,
    });
  }

  if (/^plan\s+/i.test(raw)) {
    const parsedDate = parseCommandDate(raw, options);
    const note = stripDatePhrase(raw.replace(/^plan\s+/i, ''), parsedDate.phrase);
    if (!note) return null;
    return previewResponse({
      intent: 'meal',
      badges: ['Meal plan', parsedDate.date ? `Date: ${parsedDate.date}` : 'Date: today'],
      draft: {
        meal: {
          note,
          date: parsedDate.date,
          type: 'dinner',
        },
      },
      needsConfirmation: false,
    });
  }

  const parsedDate = parseCommandDate(raw, options);
  const content = stripDatePhrase(cleanTaskText(raw), parsedDate.phrase);
  if (content.length < 2 || /^[^\w]+$/.test(content)) return null;

  return previewResponse({
    intent: 'task',
    badges: ['Task', parsedDate.date ? `Due: ${parsedDate.date}` : 'No due date'],
    draft: {
      task: {
        content,
        type: 'general',
        due_date: parsedDate.date,
      },
    },
    needsConfirmation: false,
  });
}

module.exports = { parseCommand, parseCommandDate };
