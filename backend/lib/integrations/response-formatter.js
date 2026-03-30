/**
 * Format query results into concise Telegram-friendly text.
 */

const PERIOD_LABELS = {
  today: 'Today',
  tomorrow: 'Tomorrow',
  yesterday: 'Yesterday',
  this_week: 'This Week',
  this_month: 'This Month',
  all: 'All Time',
};

function periodLabel(period) {
  return PERIOD_LABELS[period] || period;
}

function currency(amount) {
  return `$${Number(amount || 0).toFixed(2)}`;
}

function hasExplicitTime(value) {
  return /[T\s]\d{1,2}:\d{2}/.test(String(value || ''));
}

function capitalize(value) {
  const text = String(value || '');
  if (!text) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatRelativeDateTime(value) {
  if (!value) return null;

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTarget = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  const diffDays = Math.round((startOfTarget - startOfToday) / (1000 * 60 * 60 * 24));
  const showTime = hasExplicitTime(value);
  const timeLabel = showTime
    ? new Intl.DateTimeFormat('en-US', { timeStyle: 'short' }).format(parsed)
    : '';

  if (diffDays === 0) {
    return showTime ? `today at ${timeLabel}` : 'today';
  }

  if (diffDays === 1) {
    return showTime ? `tomorrow at ${timeLabel}` : 'tomorrow';
  }

  if (diffDays === -1) {
    return showTime ? `yesterday at ${timeLabel}` : 'yesterday';
  }

  const options = parsed.getFullYear() === now.getFullYear()
    ? { month: 'short', day: 'numeric' }
    : { year: 'numeric', month: 'short', day: 'numeric' };
  const dateLabel = new Intl.DateTimeFormat('en-US', options).format(parsed);
  return showTime ? `on ${dateLabel} at ${timeLabel}` : `on ${dateLabel}`;
}

function formatTasks(data, period) {
  const header = `Tasks — ${periodLabel(period)}`;
  const lines = [header, `Total: ${data.total} · Pending: ${data.pending} · Done: ${data.completed}`];

  if (data.items.length) {
    lines.push('');
    for (const task of data.items.slice(0, 10)) {
      const status = task.is_completed ? '✓' : '○';
      const typeTag = task.type !== 'general' ? ` [${task.type}]` : '';
      const dueLabel = task.due_date ? ` — ${formatRelativeDateTime(task.due_date) || task.due_date}` : '';
      lines.push(`${status} ${task.content}${typeTag}${dueLabel}`);
    }
  } else {
    lines.push('', 'No tasks found.');
  }

  return lines.join('\n');
}

function formatNotes(data, period) {
  const header = `Notes — ${periodLabel(period)}`;
  const lines = [header, `${data.total} note${data.total !== 1 ? 's' : ''} found`];

  if (data.items.length) {
    lines.push('');
    for (const note of data.items.slice(0, 10)) {
      const kindTag = note.kind === 'journal' ? ' [journal]' : '';
      lines.push(`• ${note.title}${kindTag}`);
    }
  }

  return lines.join('\n');
}

function formatFitness(data, period) {
  const header = `Fitness — ${periodLabel(period)}`;
  const stats = [];

  if (data.totalWorkouts > 0) {
    stats.push(`${data.totalWorkouts} workout${data.totalWorkouts !== 1 ? 's' : ''}`);
    if (data.totalDuration) stats.push(`${data.totalDuration} min`);
    if (data.totalCalories) stats.push(`${data.totalCalories} cal`);
    if (data.totalSteps) stats.push(`${Number(data.totalSteps).toLocaleString()} steps`);
  }

  const lines = [header];
  lines.push(stats.length ? stats.join(' · ') : 'No workouts recorded.');

  if (data.workouts?.length) {
    lines.push('');
    for (const w of data.workouts.slice(0, 7)) {
      const parts = [w.date, w.type || 'General'];
      if (w.duration_minutes) parts.push(`${w.duration_minutes}m`);
      if (w.calories_burned) parts.push(`${w.calories_burned} cal`);
      lines.push(`• ${parts.join(' · ')}`);
    }
  }

  return lines.join('\n');
}

function formatFinance(data, period) {
  const header = `Finance — ${periodLabel(period)}`;
  const sign = data.net >= 0 ? '+' : '';
  const lines = [
    header,
    `Income: ${currency(data.totalIncome)} | Expenses: ${currency(data.totalExpense)}`,
    `Net: ${sign}${currency(data.net)}`,
  ];

  if (data.byCategory?.length) {
    lines.push('', 'By category:');
    for (const [i, cat] of data.byCategory.entries()) {
      const kindLabel = cat.kind === 'income' ? '↑' : '↓';
      lines.push(`${i + 1}. ${kindLabel} ${cat.name} — ${currency(cat.total)} (${cat.count} txn${cat.count !== 1 ? 's' : ''})`);
    }
  } else {
    lines.push('', 'No transactions found.');
  }

  return lines.join('\n');
}

function formatMeals(data, period) {
  const header = `Meals — ${periodLabel(period)}`;
  const lines = [header, `${data.total} meal${data.total !== 1 ? 's' : ''} planned`];

  if (data.plans?.length) {
    lines.push('');
    for (const plan of data.plans.slice(0, 10)) {
      const recipe = plan.recipe_title ? ` — ${plan.recipe_title}` : '';
      const note = plan.note ? ` (${plan.note})` : '';
      lines.push(`• ${plan.date} ${plan.type}${recipe}${note}`);
    }
  }

  return lines.join('\n');
}

function formatTaskQueryFallback(data, payload) {
  const trimmedFilter = String(payload?.filter || '').trim();
  const items = Array.isArray(data?.items) ? data.items : [];

  if (!trimmedFilter) {
    return formatTasks(data, payload?.period);
  }

  if (!items.length) {
    return `I couldn't find anything about "${trimmedFilter}" in your tasks.`;
  }

  if (items.length === 1) {
    const task = items[0];
    if (task.due_date) {
      const relative = formatRelativeDateTime(task.due_date);
      return relative ? `${capitalize(relative)}.` : `It's due ${task.due_date}.`;
    }

    return `I found "${task.content}", but it doesn't have a due date.`;
  }

  const lines = [`I found ${items.length} matching tasks:`];
  for (const task of items.slice(0, 3)) {
    const when = task.due_date ? formatRelativeDateTime(task.due_date) : null;
    lines.push(`• ${task.content}${when ? ` — ${when}` : ''}`);
  }
  return lines.join('\n');
}

function formatNaturalQueryFallback(payload, data) {
  if (payload?.module === 'tasks') {
    return formatTaskQueryFallback(data, payload);
  }

  return formatQueryResponse(payload?.module, data, payload?.period);
}

// ---------------------------------------------------------------------------
// Dispatcher
// ---------------------------------------------------------------------------

function formatQueryResponse(module, data, period = 'this_week') {
  switch (module) {
    case 'tasks':
      return formatTasks(data, period);
    case 'notes':
      return formatNotes(data, period);
    case 'fitness':
      return formatFitness(data, period);
    case 'finance':
      return formatFinance(data, period);
    case 'meals':
      return formatMeals(data, period);
    default:
      return 'No data available for this module.';
  }
}

module.exports = {
  formatNaturalQueryFallback,
  formatQueryResponse,
  formatRelativeDateTime,
};
