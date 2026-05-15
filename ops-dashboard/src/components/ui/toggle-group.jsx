import * as React from 'react'
import { cn } from '@/lib/utils'

const ToggleGroupContext = React.createContext(null)

function ToggleGroup({ value, onValueChange, className, children, ...props }) {
  return (
    <ToggleGroupContext.Provider value={{ value, onValueChange }}>
      <div className={cn('inline-flex items-center gap-1 rounded-md bg-muted p-1', className)} {...props}>
        {children}
      </div>
    </ToggleGroupContext.Provider>
  )
}

function ToggleGroupItem({ value, className, ...props }) {
  const context = React.useContext(ToggleGroupContext)
  const selected = context?.value === value
  return (
    <button
      type="button"
      aria-pressed={selected}
      data-state={selected ? 'on' : 'off'}
      className={cn(
        'rounded-sm px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm',
        className,
      )}
      onClick={() => context?.onValueChange?.(value)}
      {...props}
    />
  )
}

export { ToggleGroup, ToggleGroupItem }
