import * as React from "react"
import { cn } from "@/lib/utils"

const variants = {
  default: "border-border bg-surface",
  muted: "border-border bg-surface-muted",
  sunken: "border-border bg-surface-sunken",
}

const Surface = React.forwardRef(({ as: Comp = "div", className, variant = "default", ...props }, ref) =>
  React.createElement(Comp, {
    ref,
    className: cn("rounded-lg border [box-shadow:var(--shadow-card)]", variants[variant], className),
    ...props,
  }),
)
Surface.displayName = "Surface"

export { Surface }
