import { cn } from '@/lib/utils'

function FieldGroup({ className, ...props }) {
  return <div className={cn('flex flex-col gap-4', className)} {...props} />
}

function Field({ className, ...props }) {
  return <div className={cn('flex flex-col gap-2', className)} {...props} />
}

function FieldLabel({ className, ...props }) {
  return <label className={cn('text-sm font-medium leading-none', className)} {...props} />
}

function FieldDescription({ className, ...props }) {
  return <p className={cn('text-sm text-muted-foreground', className)} {...props} />
}

function FieldSet({ className, ...props }) {
  return <fieldset className={cn('flex flex-col gap-3', className)} {...props} />
}

function FieldLegend({ className, ...props }) {
  return <legend className={cn('text-sm font-medium', className)} {...props} />
}

export { FieldGroup, Field, FieldLabel, FieldDescription, FieldSet, FieldLegend }
