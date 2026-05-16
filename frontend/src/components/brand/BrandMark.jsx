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
      <rect x="3.5" y="2.5" width="56" height="56" rx="15" fill="hsl(var(--surface-muted))" stroke="hsl(var(--border))" />
      <path
        d="M16 22.2C16 18.3 19.2 15 23.1 15h18.2L50 23.7v15.8c0 3.9-3.2 7.2-7.2 7.2H23.1c-3.9 0-7.1-3.2-7.1-7.2V22.2Z"
        fill="hsl(30 5% 16%)"
        opacity="0.96"
      />
      <path
        d="M16 18.6c0-3.9 3.2-7.1 7.1-7.1h17.6L50 20.8v15.5c0 3.9-3.2 7.1-7.2 7.1H23.1c-3.9 0-7.1-3.2-7.1-7.1V18.6Z"
        fill="hsl(var(--surface-overlay))"
        stroke="hsl(var(--border-strong) / 0.55)"
      />
      <path d="M40.7 11.5v7.2c0 2 1.6 3.6 3.6 3.6H50L40.7 11.5Z" fill="hsl(var(--sun))" />
      <path
        d="M21.1 33.2h14.3l5.2-4.8h8.1"
        fill="none"
        stroke="hsl(var(--sky))"
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

