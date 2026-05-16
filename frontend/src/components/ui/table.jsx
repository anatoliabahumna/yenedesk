import { cn } from "@/lib/utils"

export function TableShell({ className, ...props }) {
  return <div className={cn("overflow-hidden rounded-lg border border-border bg-card", className)} {...props} />
}

export function TableHeader({ className, ...props }) {
  return <div className={cn("border-b border-border bg-muted px-4 py-2.5 text-xs font-medium text-muted-foreground", className)} {...props} />
}

export function DateGroupHeader({ className, ...props }) {
  return <div className={cn("border-b border-border/60 bg-muted/60 px-4 py-2 text-xs font-medium text-muted-foreground", className)} {...props} />
}
