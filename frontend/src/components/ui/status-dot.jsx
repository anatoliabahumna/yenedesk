import { cn } from "@/lib/utils"

const tones = {
  neutral: "bg-muted-foreground",
  accent: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
}

export function StatusDot({ tone = "neutral", className }) {
  return <span className={cn("inline-block h-2 w-2 rounded-full", tones[tone], className)} aria-hidden="true" />
}
