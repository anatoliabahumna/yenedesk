import { cn } from '@/lib/utils'

export function SegmentedControl({
  items,
  value,
  onChange,
  className,
  label = 'Options',
  semantic = 'radio',
  idPrefix,
}) {
  const isTabs = semantic === 'tabs'
  const handleKeyDown = (event) => {
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(event.key)) return

    const currentIndex = Math.max(0, items.findIndex((item) => item.id === value))
    const lastIndex = items.length - 1
    let nextIndex = currentIndex

    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = currentIndex === lastIndex ? 0 : currentIndex + 1
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = currentIndex <= 0 ? lastIndex : currentIndex - 1
    } else if (event.key === 'Home') {
      nextIndex = 0
    } else if (event.key === 'End') {
      nextIndex = lastIndex
    }

    if (nextIndex === currentIndex || !items[nextIndex]) return
    event.preventDefault()
    const control = event.currentTarget
    onChange(items[nextIndex].id)
    window.requestAnimationFrame(() => {
      control.querySelector(`[data-segmented-index="${nextIndex}"]`)?.focus()
    })
  }

  return (
    <div
      className={cn(
        'inline-flex items-center gap-1 rounded-md border border-border bg-muted p-1 max-w-full overflow-x-auto no-scrollbar',
        className,
      )}
      role={isTabs ? 'tablist' : 'radiogroup'}
      aria-label={label}
      aria-orientation="horizontal"
      onKeyDown={handleKeyDown}
    >
      {items.map((item, index) => {
        const isActive = item.id === value
        const Icon = item.icon

        return (
          <button
            key={item.id}
            type="button"
            role={isTabs ? 'tab' : 'radio'}
            id={isTabs && idPrefix ? `${idPrefix}-${item.id}-tab` : undefined}
            aria-controls={isTabs && idPrefix ? `${idPrefix}-${item.id}-panel` : undefined}
            aria-selected={isTabs ? isActive : undefined}
            aria-checked={isTabs ? undefined : isActive}
            tabIndex={isActive ? 0 : -1}
            data-segmented-item
            data-segmented-index={index}
            className={cn(
              'inline-flex min-w-0 items-center justify-center gap-2 rounded-sm px-3 py-2 text-sm font-medium transition-[background-color,color,box-shadow] whitespace-nowrap sm:min-w-[7rem] sm:px-4',
              isActive
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:bg-background/50 hover:text-foreground',
            )}
            onClick={() => onChange(item.id)}
          >
            {Icon ? <Icon className="h-4 w-4" aria-hidden="true" /> : null}
            <span>{item.label}</span>
          </button>
        )
      })}
    </div>
  )
}

export function SegmentedPanel({ idPrefix, value, className, children }) {
  return (
    <div
      id={idPrefix ? `${idPrefix}-${value}-panel` : undefined}
      role="tabpanel"
      aria-labelledby={idPrefix ? `${idPrefix}-${value}-tab` : undefined}
      className={className}
    >
      {children}
    </div>
  )
}
