import * as React from "react"
import { cn } from "@/lib/utils"

const ListRow = React.forwardRef(
  ({
    leading,
    title,
    subtitle,
    meta,
    trailing,
    onClick,
    selected = false,
    className,
    titleClassName,
    subtitleClassName,
    children,
    type,
    "aria-current": ariaCurrent,
    ...props
  }, ref) => {
    const Comp = onClick ? "button" : "div"
    return (
      <Comp
        ref={ref}
        type={onClick ? type ?? "button" : undefined}
        aria-current={ariaCurrent ?? (selected ? "true" : undefined)}
        onClick={onClick}
        className={cn(
          "group flex w-full items-center gap-3 border-b border-border/70 border-l-2 border-l-transparent bg-transparent px-3 py-2.5 text-left transition-colors last:border-b-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          onClick && "hover:bg-accent-soft/55",
          selected && "border-l-primary bg-accent-soft/70",
          className,
        )}
        {...props}
      >
        {leading ? <div className="shrink-0">{leading}</div> : null}
        <div className="min-w-0 flex-1">
          {title ? <p className={cn("truncate text-sm font-medium text-foreground", titleClassName)}>{title}</p> : null}
          {subtitle ? <p className={cn("truncate text-sm text-muted-foreground", subtitleClassName)}>{subtitle}</p> : null}
          {meta ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{meta}</p> : null}
          {children}
        </div>
        {trailing ? <div className="shrink-0">{trailing}</div> : null}
      </Comp>
    )
  },
)
ListRow.displayName = "ListRow"

export { ListRow }
