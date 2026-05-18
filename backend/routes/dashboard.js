const express = require('express');
const rateLimit = require('express-rate-limit');
const { asyncRoute } = require('../lib/http-errors');
const { getSavedSetting, saveSettings } = require('../lib/settings-store');
const { validate } = require('../validators/middleware');
const { weatherLocationSchema } = require('../validators/dashboard');
const db = require('../database');
const { nowInTimezone, addDays, getUserTimezone } = require('../lib/dates');
const { listIngestions } = require('../lib/integrations/message-ingestions');
const { logger } = require('../lib/logger');
const { fetchWithTimeout } = require('../lib/http-client');

const router = express.Router();

// Focused rate limit for the AI-backed ask endpoint. Fireworks calls are the
// only dashboard action that costs real money and is worth shielding from a
// runaway tab or leaked credential.
const askLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 60,
  message: { error: 'Too many AI requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const DEFAULT_LOCATION = {
  latitude: 52.2297,
  longitude: 21.0122,
  location: 'Warsaw, PL',
  timezone: 'Europe/Warsaw',
};

function getWeatherLocation() {
  const saved = getSavedSetting('WEATHER_LOCATION');
  if (!saved) return DEFAULT_LOCATION;

  try {
    const parsed = JSON.parse(saved);
    if (
      Number.isFinite(parsed?.latitude) &&
      Number.isFinite(parsed?.longitude) &&
      typeof parsed?.location === 'string' &&
      parsed.location.trim()
    ) {
      return {
        latitude: parsed.latitude,
        longitude: parsed.longitude,
        location: parsed.location.trim(),
        timezone: typeof parsed?.timezone === 'string' && parsed.timezone.trim()
          ? parsed.timezone.trim()
          : DEFAULT_LOCATION.timezone,
      };
    }
  } catch {
    // Fall back to the default weather location when saved settings are malformed.
  }

  return DEFAULT_LOCATION;
}

const DEFAULT_WEATHER = {
  location: DEFAULT_LOCATION.location,
  temp: '—',
  condition: 'Unavailable',
};

const DEFAULT_QUOTE = {
  text: 'Stay close to what matters, and let the noise wait.',
  author: 'Yene Desk',
  source: 'Fallback',
  sourceUrl: 'https://zenquotes.io/',
};

function isSettingEnabled(key) {
  return String(getSavedSetting(key) || '').trim().toLowerCase() === 'true';
}

function getEnabledModules() {
  return {
    finance: isSettingEnabled('modules.finance.enabled'),
    fitness: isSettingEnabled('modules.fitness.enabled'),
    meal: isSettingEnabled('modules.meal.enabled'),
  };
}

const cache = {
  weather: {
    expiresAt: 0,
    value: null,
  },
  quote: {
    expiresAt: 0,
    value: null,
  },
};

function getWeatherLabel(code) {
  if (code === 0) return 'Clear';
  if (code <= 3) return 'Partly Cloudy';
  if (code <= 48) return 'Fog';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow';
  if (code <= 82) return 'Showers';
  if (code <= 99) return 'Storm';
  return 'Conditions Unavailable';
}

function rowsByDate(rows) {
  return new Map(rows.map((row) => [row.date, row]));
}

function daysBetween(startIso, endIso) {
  if (!startIso || !endIso) return null;
  const start = new Date(`${String(startIso).slice(0, 10)}T00:00:00.000Z`);
  const end = new Date(`${String(endIso).slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return Math.max(0, Math.floor((end - start) / 86400000));
}

function percentDelta(current, previous) {
  const currentValue = Number(current) || 0;
  const previousValue = Number(previous) || 0;
  if (!previousValue) return currentValue ? null : 0;
  return Math.round(((currentValue - previousValue) / previousValue) * 1000) / 10;
}

function sumRows(rows, key) {
  return rows.reduce((sum, row) => sum + (Number(row?.[key]) || 0), 0);
}

function buildRecentActivity({ today, focusTasks, recentNotes, openInbox, recentTransactions, recentWorkouts, recentMealPlans }) {
  const activities = [];

  for (const task of focusTasks.slice(0, 3)) {
    activities.push({
      id: `task-${task.id}`,
      kind: 'task',
      title: task.content,
      timestamp: task.updated_at || task.created_at || today,
      route: '/tasks',
      module: 'tasks',
    });
  }

  for (const note of recentNotes.slice(0, 3)) {
    activities.push({
      id: `note-${note.id}`,
      kind: note.kind || 'note',
      title: note.title || 'Untitled note',
      timestamp: note.updated_at || note.created_at || today,
      route: '/notes',
      module: 'notes',
    });
  }

  for (const item of openInbox.slice(0, 3)) {
    activities.push({
      id: `inbox-${item.id}`,
      kind: 'inbox',
      title: item.raw_text || 'Pending capture',
      timestamp: item.created_at || today,
      route: '/inbox',
      module: 'inbox',
    });
  }

  for (const transaction of recentTransactions) {
    activities.push({
      id: `finance-${transaction.id}`,
      kind: transaction.category_kind || 'finance',
      title: transaction.note || transaction.category_name || 'Transaction',
      timestamp: transaction.created_at || transaction.date,
      route: '/finance',
      module: 'finance',
    });
  }

  for (const workout of recentWorkouts) {
    activities.push({
      id: `fitness-${workout.id}`,
      kind: 'workout',
      title: workout.type || 'Workout',
      timestamp: workout.created_at || workout.date,
      route: '/fitness',
      module: 'fitness',
    });
  }

  for (const plan of recentMealPlans) {
    activities.push({
      id: `meal-${plan.id}`,
      kind: 'meal',
      title: plan.recipe_title || plan.note || 'Meal plan',
      timestamp: plan.created_at || plan.date,
      route: '/meals',
      module: 'meals',
    });
  }

  return activities
    .filter((activity) => activity.title)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 12);
}

async function fetchJson(url) {
  const response = await fetchWithTimeout(url, {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }

  return response.json();
}

async function getWeather() {
  if (cache.weather.value && cache.weather.expiresAt > Date.now()) {
    return cache.weather.value;
  }

  const location = getWeatherLocation();

  const weatherData = await fetchJson(
    `https://api.open-meteo.com/v1/forecast?latitude=${location.latitude}&longitude=${location.longitude}&current=temperature_2m,weather_code&timezone=${encodeURIComponent(location.timezone)}`,
  );

  if (typeof weatherData?.current?.temperature_2m !== 'number') {
    throw new Error('Weather response was missing current temperature');
  }

  const weather = {
    location: location.location,
    temp: `${Math.round(weatherData.current.temperature_2m)}°C`,
    condition: getWeatherLabel(weatherData.current.weather_code),
  };

  cache.weather = {
    value: weather,
    expiresAt: Date.now() + 15 * 60 * 1000,
  };

  return weather;
}

async function getQuoteOfTheDay() {
  if (cache.quote.value && cache.quote.expiresAt > Date.now()) {
    return cache.quote.value;
  }

  const quoteData = await fetchJson('https://zenquotes.io/api/today');
  const [quote] = Array.isArray(quoteData) ? quoteData : [];

  if (!quote?.q || !quote?.a) {
    throw new Error('Quote response was missing fields');
  }

  const dailyQuote = {
    text: quote.q,
    author: quote.a,
    source: 'ZenQuotes',
    sourceUrl: 'https://zenquotes.io/api/today',
  };

  cache.quote = {
    value: dailyQuote,
    expiresAt: Date.now() + 12 * 60 * 60 * 1000,
  };

  return dailyQuote;
}

router.get('/context', async (_req, res) => {
  const [weatherResult, quoteResult] = await Promise.allSettled([
    getWeather(),
    getQuoteOfTheDay(),
  ]);

  if (weatherResult.status === 'rejected') {
    logger.warn({ err: weatherResult.reason }, 'dashboard weather fetch failed');
  }

  if (quoteResult.status === 'rejected') {
    logger.warn({ err: quoteResult.reason }, 'dashboard quote fetch failed');
  }

  res.set('Cache-Control', 'no-store');
  res.json({
    weather:
      weatherResult.status === 'fulfilled'
        ? weatherResult.value
        : cache.weather.value || DEFAULT_WEATHER,
    quote:
      quoteResult.status === 'fulfilled'
        ? quoteResult.value
        : cache.quote.value || DEFAULT_QUOTE,
  });
});

router.get('/weather-location', (_req, res) => {
  res.json(getWeatherLocation());
});

// City search proxy. Uses Open-Meteo's geocoding API (no key, no rate limits
// the iOS app could easily trip). Keeps the call server-side so we can swap
// providers later without an iOS rebuild.
router.get('/weather-search', asyncRoute(async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json({ results: [] });

  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=10&language=en&format=json`;
  let payload;
  try {
    payload = await fetchJson(url);
  } catch {
    return res.status(503).json({ error: 'Geocoding service unavailable' });
  }

  const results = (payload?.results || [])
    .filter((r) => Number.isFinite(r?.latitude) && Number.isFinite(r?.longitude))
    .map((r) => ({
      name: r.name,
      country: r.country || '',
      admin1: r.admin1 || '',
      latitude: r.latitude,
      longitude: r.longitude,
      timezone: r.timezone || 'UTC',
      // A nice display label the iOS app can show without composing locally.
      label: [r.name, r.admin1, r.country].filter(Boolean).join(', '),
    }));

  res.set('Cache-Control', 'no-store');
  res.json({ results });
}));

router.put('/weather-location', validate(weatherLocationSchema), (req, res) => {
  const { latitude, longitude, location, timezone } = req.body;
  const nextLocation = {
    latitude,
    longitude,
    location: location.trim(),
    timezone: timezone && timezone.trim() ? timezone.trim() : 'UTC',
  };

  saveSettings({ WEATHER_LOCATION: JSON.stringify(nextLocation) });
  cache.weather = {
    expiresAt: 0,
    value: null,
  };

  return res.json(nextLocation);
});

router.get('/summary', asyncRoute(async (_req, res) => {
  const today = nowInTimezone(getUserTimezone());
  const weekStart = addDays(today, -6);
  const dailyDates = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const enabledModules = getEnabledModules();

  const [weatherResult, quoteResult] = await Promise.allSettled([
    getWeather(),
    getQuoteOfTheDay(),
  ]);

  const focusTasks = db.prepare(`
    SELECT * FROM tasks
    WHERE is_completed = 0 AND deleted_at IS NULL
    ORDER BY
      CASE
        WHEN due_date IS NULL THEN 4
        WHEN substr(due_date, 1, 10) < ? THEN 0
        WHEN substr(due_date, 1, 10) = ? THEN 1
        WHEN type = 'focus' THEN 2
        ELSE 3
      END,
      sort_order ASC,
      due_date ASC,
      created_at DESC
    LIMIT 6
  `).all(today, today);

  const recentNotes = db.prepare(`
    SELECT * FROM notes
    WHERE deleted_at IS NULL
    ORDER BY is_pinned DESC, updated_at DESC
    LIMIT 5
  `).all();

  const openInbox = listIngestions({ statuses: ['pending'], limit: 10 });

  const previousWeekStart = addDays(weekStart, -7);
  const previousWeekEnd = addDays(weekStart, -1);
  let weeklySpendRow = { expense_total: 0, income_total: 0, transaction_count: 0 };
  let previousWeeklySpendRow = { expense_total: 0 };
  let dailySpendRows = new Map();
  if (enabledModules.finance) {
    weeklySpendRow = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN c.kind = 'expense' THEN t.amount ELSE 0 END), 0) AS expense_total,
        COALESCE(SUM(CASE WHEN c.kind = 'income' THEN t.amount ELSE 0 END), 0) AS income_total,
        COUNT(*) AS transaction_count
      FROM finance_transactions t
      JOIN finance_categories c ON c.id = t.category_id
      WHERE t.deleted_at IS NULL
        AND t.date >= ? AND t.date <= ?
    `).get(weekStart, today);

    previousWeeklySpendRow = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN c.kind = 'expense' THEN t.amount ELSE 0 END), 0) AS expense_total
      FROM finance_transactions t
      JOIN finance_categories c ON c.id = t.category_id
      WHERE t.deleted_at IS NULL
        AND t.date >= ? AND t.date <= ?
    `).get(previousWeekStart, previousWeekEnd);

    dailySpendRows = rowsByDate(db.prepare(`
      SELECT
        t.date AS date,
        COALESCE(SUM(CASE WHEN c.kind = 'expense' THEN t.amount ELSE 0 END), 0) AS expense,
        COALESCE(SUM(CASE WHEN c.kind = 'income' THEN t.amount ELSE 0 END), 0) AS income
      FROM finance_transactions t
      JOIN finance_categories c ON c.id = t.category_id
      WHERE t.deleted_at IS NULL
        AND t.date >= ? AND t.date <= ?
      GROUP BY t.date
    `).all(weekStart, today));
  }

  let dailyWorkoutRows = new Map();
  if (enabledModules.fitness) {
    dailyWorkoutRows = rowsByDate(db.prepare(`
      SELECT
        date,
        COUNT(*) AS count,
        COALESCE(SUM(duration_minutes), 0) AS minutes
      FROM fitness_workouts
      WHERE date >= ? AND date <= ?
      GROUP BY date
    `).all(weekStart, today));
  }

  let dailyMealRows = new Map();
  if (enabledModules.meal) {
    dailyMealRows = rowsByDate(db.prepare(`
      SELECT date, COUNT(*) AS count
      FROM meal_plans
      WHERE deleted_at IS NULL
        AND date >= ? AND date <= ?
      GROUP BY date
    `).all(weekStart, today));
  }

  const dailyTaskCreatedRows = rowsByDate(db.prepare(`
    SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS created
    FROM tasks
    WHERE deleted_at IS NULL
      AND substr(created_at, 1, 10) >= ?
      AND substr(created_at, 1, 10) <= ?
    GROUP BY substr(created_at, 1, 10)
  `).all(weekStart, today));

  const dailyTaskCompletedRows = rowsByDate(db.prepare(`
    SELECT substr(completed_at, 1, 10) AS date, COUNT(*) AS completed
    FROM tasks
    WHERE deleted_at IS NULL
      AND is_completed = 1
      AND completed_at IS NOT NULL
      AND substr(completed_at, 1, 10) >= ?
      AND substr(completed_at, 1, 10) <= ?
    GROUP BY substr(completed_at, 1, 10)
  `).all(weekStart, today));

  const dailySpend = dailyDates.map((date) => {
    const row = dailySpendRows.get(date);
    return {
      date,
      expense: Number(row?.expense) || 0,
      income: Number(row?.income) || 0,
    };
  });
  const dailyWorkouts = dailyDates.map((date) => {
    const row = dailyWorkoutRows.get(date);
    return {
      date,
      count: Number(row?.count) || 0,
      minutes: Number(row?.minutes) || 0,
    };
  });
  const dailyMealCount = dailyDates.map((date) => {
    const row = dailyMealRows.get(date);
    return {
      date,
      count: Number(row?.count) || 0,
    };
  });
  const dailyTaskCounts = dailyDates.map((date) => ({
    date,
    completed: Number(dailyTaskCompletedRows.get(date)?.completed) || 0,
    created: Number(dailyTaskCreatedRows.get(date)?.created) || 0,
  }));

  const month = today.slice(0, 7);
  const monthStart = `${month}-01`;
  const nextMonthDate = new Date(`${monthStart}T00:00:00.000Z`);
  nextMonthDate.setUTCMonth(nextMonthDate.getUTCMonth() + 1);
  const nextMonth = nextMonthDate.toISOString().slice(0, 10);

  let financeSummaryRow = { expense_total: 0, income_total: 0, transaction_count: 0 };
  let budgetCapRow = { budget_cap: 0 };
  let budgetWarnings = [];
  if (enabledModules.finance) {
    financeSummaryRow = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN c.kind = 'expense' THEN t.amount ELSE 0 END), 0) AS expense_total,
        COALESCE(SUM(CASE WHEN c.kind = 'income' THEN t.amount ELSE 0 END), 0) AS income_total,
        COUNT(*) AS transaction_count
      FROM finance_transactions t
      JOIN finance_categories c ON c.id = t.category_id
      WHERE t.deleted_at IS NULL
        AND t.date >= ?
        AND t.date < ?
    `).get(monthStart, nextMonth);

    budgetCapRow = db.prepare(`
      SELECT COALESCE(SUM(b.amount), 0) AS budget_cap
      FROM finance_budgets b
      JOIN finance_categories c ON c.id = b.category_id
      WHERE b.month = ? AND c.kind = 'expense'
    `).get(month);

    budgetWarnings = db.prepare(`
      SELECT
        c.id AS category_id,
        c.name,
        COALESCE(SUM(t.amount), 0) AS spent,
        b.amount AS budget
      FROM finance_budgets b
      JOIN finance_categories c ON c.id = b.category_id
      LEFT JOIN finance_transactions t
        ON t.category_id = c.id
       AND t.deleted_at IS NULL
       AND t.date >= ?
       AND t.date < ?
      WHERE b.month = ?
      GROUP BY c.id
      HAVING b.amount > 0 AND spent >= b.amount * 0.8
      ORDER BY spent / b.amount DESC
      LIMIT 3
    `).all(monthStart, nextMonth, month);
  }

  const todayJournal = db.prepare(`
    SELECT * FROM notes
    WHERE deleted_at IS NULL AND journal_date = ?
    LIMIT 1
  `).get(today) || null;

  const dashboardPinnedNote = db.prepare(`
    SELECT * FROM notes
    WHERE deleted_at IS NULL AND is_dashboard_pinned = 1
    LIMIT 1
  `).get() || null;

  let weeklyWorkoutsRow = { workout_count: 0, minutes_total: 0 };
  let previousWeeklyWorkoutsRow = { minutes_total: 0 };
  let recentWorkouts = [];
  if (enabledModules.fitness) {
    weeklyWorkoutsRow = db.prepare(`
      SELECT
        COUNT(*) AS workout_count,
        COALESCE(SUM(duration_minutes), 0) AS minutes_total
      FROM fitness_workouts
      WHERE date >= ? AND date <= ?
    `).get(weekStart, today);

    previousWeeklyWorkoutsRow = db.prepare(`
      SELECT COALESCE(SUM(duration_minutes), 0) AS minutes_total
      FROM fitness_workouts
      WHERE date >= ? AND date <= ?
    `).get(previousWeekStart, previousWeekEnd);

    recentWorkouts = db.prepare(`
      SELECT * FROM fitness_workouts
      ORDER BY date DESC, created_at DESC
      LIMIT 3
    `).all();
  }

  let mealsLoggedRow = { plan_count: 0 };
  let recentMealPlans = [];
  if (enabledModules.meal) {
    mealsLoggedRow = db.prepare(`
      SELECT COUNT(*) AS plan_count
      FROM meal_plans
      WHERE deleted_at IS NULL
        AND date >= ? AND date <= ?
    `).get(weekStart, today);

    recentMealPlans = db.prepare(`
      SELECT p.*, r.title AS recipe_title
      FROM meal_plans p
      LEFT JOIN meal_recipes r ON r.id = p.recipe_id
      WHERE p.deleted_at IS NULL
      ORDER BY p.date DESC, p.created_at DESC
      LIMIT 3
    `).all();
  }

  let recentTransactions = [];
  if (enabledModules.finance) {
    recentTransactions = db.prepare(`
      SELECT t.*, c.name AS category_name, c.kind AS category_kind
      FROM finance_transactions t
      JOIN finance_categories c ON c.id = t.category_id
      WHERE t.deleted_at IS NULL
      ORDER BY t.date DESC, t.created_at DESC
      LIMIT 3
    `).all();
  }

  const taskInsightRow = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN is_completed = 0 AND due_date IS NOT NULL AND substr(due_date, 1, 10) = ? THEN 1 ELSE 0 END), 0) AS due_today,
      COALESCE(SUM(CASE WHEN is_completed = 0 AND due_date IS NOT NULL AND substr(due_date, 1, 10) < ? THEN 1 ELSE 0 END), 0) AS overdue,
      COALESCE(SUM(CASE WHEN is_completed = 0 THEN 1 ELSE 0 END), 0) AS backlog
    FROM tasks
    WHERE deleted_at IS NULL
  `).get(today, today);

  const sourceBreakdown = openInbox.reduce((breakdown, item) => {
    const source = item.provider || 'unknown';
    breakdown[source] = (breakdown[source] || 0) + 1;
    return breakdown;
  }, {});
  const oldestInboxDate = openInbox.reduce((oldest, item) => {
    const createdAt = item.created_at ? String(item.created_at).slice(0, 10) : null;
    if (!createdAt) return oldest;
    return !oldest || createdAt < oldest ? createdAt : oldest;
  }, null);

  const monthSpend = Number(financeSummaryRow.expense_total) || 0;
  const budgetCap = Number(budgetCapRow.budget_cap) || 0;
  const monthLength = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const dayOfMonth = Math.min(monthLength, Math.max(1, Number(today.slice(8, 10)) || 1));
  const remainingDays = Math.max(1, monthLength - dayOfMonth + 1);
  const burnPct = budgetCap > 0 ? Math.round((monthSpend / budgetCap) * 1000) / 10 : null;
  const pacePct = Math.round((dayOfMonth / monthLength) * 1000) / 10;
  const safePerDay = budgetCap > 0 ? Math.max(0, Math.round(((budgetCap - monthSpend) / remainingDays) * 100) / 100) : null;

  const insights = {
    inbox: {
      count: openInbox.length,
      oldestAgeDays: oldestInboxDate ? daysBetween(oldestInboxDate, today) : null,
      sourceBreakdown,
      label: openInbox.length ? `${openInbox.length} pending` : 'Inbox clear',
    },
    tasks: {
      dueToday: Number(taskInsightRow.due_today) || 0,
      overdue: Number(taskInsightRow.overdue) || 0,
      backlog: Number(taskInsightRow.backlog) || 0,
      completed7d: sumRows(dailyTaskCounts, 'completed'),
      created7d: sumRows(dailyTaskCounts, 'created'),
      paceLabel: `${sumRows(dailyTaskCounts, 'completed')} done / ${sumRows(dailyTaskCounts, 'created')} created`,
    },
  };

  if (enabledModules.finance) {
    insights.finance = {
      spend7d: Number(weeklySpendRow.expense_total) || 0,
      spend7dDeltaPct: percentDelta(weeklySpendRow.expense_total, previousWeeklySpendRow.expense_total),
      safePerDay,
      monthSpend,
      burnPct,
      pacePct,
    };
  }

  if (enabledModules.fitness) {
    insights.fitness = {
      minutes7d: Number(weeklyWorkoutsRow.minutes_total) || 0,
      sessions7d: Number(weeklyWorkoutsRow.workout_count) || 0,
      minutesDeltaPct: percentDelta(weeklyWorkoutsRow.minutes_total, previousWeeklyWorkoutsRow.minutes_total),
      goalMinutes: 150,
      paceLabel: `${Number(weeklyWorkoutsRow.minutes_total) || 0} / 150 min`,
    };
  }

  if (enabledModules.meal) {
    insights.meals = {
      planned7d: Number(mealsLoggedRow.plan_count) || 0,
      ratioLabel: `${Number(mealsLoggedRow.plan_count) || 0} / 7 planned`,
      missingDays: dailyMealCount.filter((day) => Number(day.count) === 0).map((day) => day.date),
    };
  }

  const moduleArtifacts = {
    today: {
      dateLabel: today,
      weatherLabel: weatherResult.status === 'fulfilled'
        ? `${weatherResult.value.temp} ${weatherResult.value.condition}`
        : DEFAULT_WEATHER.condition,
    },
    tasks: {
      week: dailyTaskCounts,
      backlog: insights.tasks.backlog,
    },
    inbox: {
      pending: openInbox.length,
      sourceBreakdown,
    },
    review: {
      weekStart,
      today,
    },
  };

  if (enabledModules.finance) {
    moduleArtifacts.finance = {
      month,
      spend: monthSpend,
      budgetCap,
      burnPct,
    };
  }

  if (enabledModules.fitness) {
    moduleArtifacts.fitness = {
      minutes7d: insights.fitness.minutes7d,
      sessions7d: insights.fitness.sessions7d,
    };
  }

  if (enabledModules.meal) {
    moduleArtifacts.meals = {
      planned7d: insights.meals.planned7d,
      missingDays: insights.meals.missingDays,
    };
  }

  const recentActivity = buildRecentActivity({
    today,
    focusTasks,
    recentNotes,
    openInbox,
    recentTransactions,
    recentWorkouts,
    recentMealPlans,
  });

  const modulesPayload = {
    tasks: {
      today: focusTasks.slice(0, 5),
    },
    notes: {
      todayJournal,
      dashboardPinnedNote,
      recent: recentNotes.slice(0, 3),
    },
  };

  if (enabledModules.finance) {
    modulesPayload.finance = {
      month,
      sentence: Number(financeSummaryRow.expense_total)
        ? `You've spent ${Number(financeSummaryRow.expense_total).toFixed(2)} this month.`
        : 'No spending logged this month.',
      totals: {
        expense: Number(financeSummaryRow.expense_total) || 0,
        income: Number(financeSummaryRow.income_total) || 0,
        transactionCount: Number(financeSummaryRow.transaction_count) || 0,
      },
      warnings: budgetWarnings.map((row) => ({
        ...row,
        spent: Number(row.spent) || 0,
        budget: Number(row.budget) || 0,
      })),
    };
  }

  const weekly = {};
  if (enabledModules.finance) {
    weekly.spend = {
      expense: Number(weeklySpendRow.expense_total) || 0,
      income: Number(weeklySpendRow.income_total) || 0,
      transactionCount: Number(weeklySpendRow.transaction_count) || 0,
    };
  }
  if (enabledModules.fitness) {
    weekly.workouts = {
      count: Number(weeklyWorkoutsRow.workout_count) || 0,
      minutes: Number(weeklyWorkoutsRow.minutes_total) || 0,
    };
  }
  if (enabledModules.meal) {
    weekly.mealsLogged = Number(mealsLoggedRow.plan_count) || 0;
  }

  const payload = {
    weather: weatherResult.status === 'fulfilled'
      ? weatherResult.value
      : (cache.weather.value || DEFAULT_WEATHER),
    quote: quoteResult.status === 'fulfilled'
      ? quoteResult.value
      : (cache.quote.value || DEFAULT_QUOTE),
    focusTasks,
    modules: modulesPayload,
    openInbox,
    recentNotes,
    dailyTaskCounts,
    insights,
    recentActivity,
    moduleArtifacts,
    weekly,
    today,
    weekStart,
    generatedAt: new Date().toISOString(),
  };

  if (enabledModules.finance) payload.dailySpend = dailySpend;
  if (enabledModules.fitness) payload.dailyWorkouts = dailyWorkouts;
  if (enabledModules.meal) payload.dailyMealCount = dailyMealCount;

  res.set('Cache-Control', 'no-store');
  res.json(payload);
}));

router.get('/open-loops', (_req, res) => {
  const today = nowInTimezone(getUserTimezone());
  const staleCutoff = addDays(today, -14);

  const overdueTasks = db.prepare(`
    SELECT COUNT(*) AS count FROM tasks
    WHERE is_completed = 0
      AND deleted_at IS NULL
      AND due_date IS NOT NULL
      AND substr(due_date, 1, 10) < ?
  `).get(today).count;

  const staleNotes = db.prepare(`
    SELECT COUNT(*) AS count FROM notes
    WHERE deleted_at IS NULL
      AND is_pinned = 0
      AND substr(updated_at, 1, 10) < ?
  `).get(staleCutoff).count;

  const unprocessedInbox = listIngestions({ statuses: ['pending'], limit: 100 }).length;

  res.set('Cache-Control', 'no-store');
  res.json({ overdueTasks, staleNotes, unprocessedInbox });
});

router.post('/ask', askLimiter, (_req, res) => res.redirect(308, '/api/ai/ask'));

module.exports = router;
