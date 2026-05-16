import * as React from "react"
import { cn } from "@/lib/utils"

const tones = {
  neutral: "border-border bg-muted text-muted-foreground",
  accent: "border-primary/20 bg-accent-soft text-foreground",
  success: "border-success/20 bg-success/10 text-success",
  warning: "border-warning/25 bg-warning/10 text-warning",
  danger: "border-danger/25 bg-danger/10 text-danger",
}

const Badge = React.forwardRef(({ className, tone = "neutral", ...props }, ref) => (
  <span
    ref={ref}
    className={cn(
      "inline-flex h-6 items-center rounded-full border px-2 text-xs font-medium leading-none",
      tones[tone],
      className,
    )}
    {...props}
  />
))
Badge.displayName = "Badge"

export { Badge }
