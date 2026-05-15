/**
 * Format an already-selected Date for date inputs and legacy module forms.
 * Do not use this helper for dashboard "today" computations; use the
 * server-supplied `today` value instead.
 */
export function getLocalDateString(date = new Date()) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}
