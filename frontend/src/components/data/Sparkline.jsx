import { cn } from '@/lib/utils'

function normalizePoints(values) {
  const points = Array.isArray(values) ? values.map((value) => Number(value) || 0) : []
  if (points.length === 0) return [0, 0]
  if (points.length === 1) return [points[0], points[0]]
  return points.slice(-7)
}

function buildPath(values, width, height) {
  const points = normalizePoints(values)
  const min = Math.min(...points)
  const max = Math.max(...points)
  const range = max - min || 1
  const step = width / Math.max(points.length - 1, 1)

  return points
    .map((value, index) => {
      const x = index * step
      const y = height - ((value - min) / range) * height
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`
    })
    .join(' ')
}

export function Sparkline({ values, title, className }) {
  const width = 96
  const height = 28
  const path = buildPath(values, width, height)

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={cn('h-7 w-24 overflow-visible text-sky', className)}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : 'true'}
      data-testid="sparkline"
    >
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

