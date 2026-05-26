import * as React from "react"
import { cn } from "@/lib/utils"
import { Label } from "@/components/ui/label"

const FieldLabel = React.forwardRef(({ className, ...props }, ref) => (
  <Label ref={ref} className={cn("yd-field-label", className)} {...props} />
))
FieldLabel.displayName = "FieldLabel"

export { FieldLabel }
