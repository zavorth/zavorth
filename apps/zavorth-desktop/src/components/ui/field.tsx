/**
 * Zavorth Accessible Form Field Wrapper.
 * Consistent vertical stacking of labels, control primitives, and feedback hints.
 */

import type { ReactNode } from 'react'
import * as React from 'react'

import { cn } from '@/lib/utils'

export interface FieldProps {
  children: ReactNode
  htmlFor?: string
  label: ReactNode
  optional?: boolean
  optionalLabel?: string
}

export function Field({
  children,
  htmlFor,
  label,
  optional,
  optionalLabel
}: FieldProps): React.JSX.Element {
  return (
    <div data-slot="form-field" className="grid gap-1.5">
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

export interface FieldHintProps {
  children: ReactNode
  error?: boolean
}

export function FieldHint({ children, error }: FieldHintProps): React.JSX.Element {
  return (
    <p
      data-slot="form-field-hint"
      className={cn('text-[0.66rem] leading-4', error ? 'text-destructive' : 'text-muted-foreground')}
    >
      {children}
    </p>
  )
}
