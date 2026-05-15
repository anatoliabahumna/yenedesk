function formatDueDate(value) {
  if (!value) return 'No due date';

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'No due date';

  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
}

function formatCurrency(amount) {
  return `$${Number(amount || 0).toFixed(2)}`;
}

function formatDraftAction(action, index) {
  if (action.kind === 'reminder') {
    return `${index}. Reminder: ${action.content} (${formatDueDate(action.due_date)})`;
  }

  if (action.kind === 'note' || action.kind === 'journal') {
    const label = action.kind === 'journal' ? 'Journal' : 'Note';
    const tags = action.tags?.length ? ` #${action.tags.join(' #')}` : '';
    return `${index}. ${label}: ${action.title}${tags}`;
  }

  if (action.kind === 'workout') {
    const parts = [action.type || 'Workout', action.date];
    if (action.duration_minutes) parts.push(`${action.duration_minutes}m`);
    if (action.calories_burned) parts.push(`${action.calories_burned} cal`);
    if (action.steps) parts.push(`${action.steps} steps`);
    return `${index}. Workout: ${parts.join(' · ')}`;
  }

  if (action.kind === 'expense') {
    const kindLabel = action.category_kind === 'income' ? 'Income' : 'Expense';
    const recurrence = action.recurrence_rule ? ` · repeats ${action.recurrence_rule}` : '';
    return `${index}. ${kindLabel}: ${formatCurrency(action.amount)} — ${action.category_name || action.category_hint} (${action.date})${recurrence}`;
  }

  if (action.kind === 'budget') {
    return `${index}. Budget: ${action.category_name} ${formatCurrency(action.amount)}${action.month ? ` (${action.month})` : ''}`;
  }

  if (action.kind === 'meal') {
    const note = action.note ? ` — ${action.note}` : '';
    return `${index}. Meal: ${action.type} on ${action.date}${note}`;
  }

  if (action.kind === 'task') {
    const typeLabel = action.type === 'focus' ? ' [focus]' : '';
    const recurrence = action.recurrence_rule ? ` · repeats ${action.recurrence_rule}` : '';
    return `${index}. Task: ${action.content}${typeLabel}${recurrence}`;
  }

  return `${index}. ${action.kind}: ${action.content || action.title || JSON.stringify(action)}`;
}

function formatPreviewMessage(actions, statusLabel = 'Confirm to save these items.') {
  const lines = ['Preview', ''];

  for (const [index, action] of actions.entries()) {
    lines.push(formatDraftAction(action, index + 1));
  }

  lines.push('', statusLabel);
  return lines.join('\n');
}

module.exports = {
  formatDraftAction,
  formatPreviewMessage,
};
