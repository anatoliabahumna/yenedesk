import { cn } from "@/lib/utils"

export function Toolbar({ left, center, right, className }) {
  return (
    <div className={cn("flex flex-col gap-3 md:flex-row md:items-center md:justify-between", className)}>
      <div className="flex min-w-0 flex-1 items-center gap-2">{left}</div>
      {center ? <div className="flex items-center gap-2">{center}</div> : null}
      {right ? <div className="flex items-center gap-2">{right}</div> : null}
    </div>
  )
}
