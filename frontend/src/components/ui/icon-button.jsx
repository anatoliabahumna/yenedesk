import * as React from "react"
import { cn } from "@/lib/utils"

const IconButton = React.forwardRef(({ className, icon: Icon, children, "aria-label": ariaLabel, ...props }, ref) => {
  if (!ariaLabel) {
    throw new Error("IconButton requires an aria-label")
  }
  return (
    <button
      ref={ref}
      type="button"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent-soft hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {Icon ? <Icon className="h-4 w-4" aria-hidden="true" /> : children}
    </button>
  )
})
IconButton.displayName = "IconButton"

export { IconButton }
