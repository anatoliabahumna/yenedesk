import { cn } from "@/lib/utils"

export function TableShell({ className, ...props }) {
  return <div className={cn("overflow-hidden rounded-md border border-border/70 bg-transparent", className)} {...props} />
}

export function TableHeader({ className, ...props }) {
  return <div className={cn("border-b border-border/70 bg-muted/40 px-4 py-2.5 text-xs font-medium text-muted-foreground", className)} {...props} />
}

export function DateGroupHeader({ className, ...props }) {
  return <div className={cn("border-b border-border/60 bg-muted/35 px-4 py-2 text-xs font-medium text-muted-foreground", className)} {...props} />
}
