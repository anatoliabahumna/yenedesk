import { cn } from '@/lib/utils'

const sizeClasses = {
  xs: 'h-6 w-6',
  sm: 'h-8 w-8',
  md: 'h-10 w-10',
  lg: 'h-12 w-12',
  xl: 'h-16 w-16',
}

export function BrandMark({ size = 'md', title, className }) {
  const accessibilityProps = title
    ? { role: 'img', 'aria-label': title }
    : { 'aria-hidden': 'true' }

  return (
    <svg
      viewBox="0 0 64 64"
      className={cn('shrink-0 overflow-visible', sizeClasses[size] || sizeClasses.md, className)}
      {...accessibilityProps}
    >
      <rect x="7" y="7" width="50" height="50" rx="12" fill="hsl(var(--foreground))" />
      <text
        x="32"
        y="39"
        textAnchor="middle"
        fontFamily="var(--font-display)"
        fontSize="30"
        fontWeight="460"
        fill="hsl(var(--surface))"
      >
        y
      </text>
    </svg>
  )
}
