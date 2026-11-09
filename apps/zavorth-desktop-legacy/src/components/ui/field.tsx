import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

export function Field({
  children,
  htmlFor,
  label,
  optional,
  optionalLabel
}: {
  children: ReactNode
  htmlFor?: string
  label: ReactNode
  optional?: boolean
  optionalLabel?: string
}) {
  return (
    <div className="grid gap-1.5">
      <label
        className="flex items-baseline gap-2 text-xs font-medium text-foreground"
        htmlFor={htmlFor}
        id={htmlFor ? `${htmlFor}-label` : undefined}
      >
        {label}
        {optional && optionalLabel && (
          <span className="text-[0.65rem] font-normal text-muted-foreground">{optionalLabel}</span>
        )}
      </label>
      {children}
    </div>
  )
}

export function FieldHint({ children, error }: { children: ReactNode; error?: boolean }) {
  return (
    <p className={cn('text-[0.6875rem] leading-4', error ? 'text-destructive font-medium' : 'text-muted-foreground')}>
      {children}
    </p>
  )
}
