import * as React from "react"
import { cn } from "@/lib/utils"

const variants = {
  default: "border-border/70 bg-transparent",
  muted: "border-border/70 bg-surface-muted/45",
  sunken: "border-border/70 bg-surface-sunken/45",
  raised: "border-border bg-surface-overlay [box-shadow:var(--shadow-pop)]",
}

const Surface = React.forwardRef(({ as: Comp = "div", className, variant = "default", ...props }, ref) =>
  React.createElement(Comp, {
    ref,
    className: cn("rounded-md border", variants[variant], className),
    ...props,
  }),
)
Surface.displayName = "Surface"

export { Surface }
