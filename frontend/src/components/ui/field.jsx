import { cloneElement, isValidElement, useId } from "react"
import { Label } from "./label"
import { cn } from "@/lib/utils"

export function Field({ label, htmlFor, hint, error, children, className }) {
  const generatedId = useId()
  const messageId = error || hint ? `${htmlFor || generatedId}-${error ? 'error' : 'hint'}` : undefined
  const fieldControl = isValidElement(children) && messageId
    ? cloneElement(children, {
        'aria-describedby': [children.props['aria-describedby'], messageId].filter(Boolean).join(' '),
        'aria-invalid': error ? 'true' : children.props['aria-invalid'],
        'aria-errormessage': error ? children.props['aria-errormessage'] || messageId : children.props['aria-errormessage'],
      })
    : children

  return (
    <div className={cn("space-y-2", className)}>
      {label ? <Label htmlFor={htmlFor}>{label}</Label> : null}
      {fieldControl}
      {error ? <p id={messageId} className="text-xs text-danger" role="alert">{error}</p> : hint ? <p id={messageId} className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}
