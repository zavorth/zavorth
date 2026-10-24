/**
 * Zavorth Validating Live Sanitized Input.
 * Real-time input transformation pipeline preventing invalid string characters.
 */

import * as React from 'react'

import { Input } from './input'

export interface SanitizedInputProps extends Omit<React.ComponentProps<typeof Input>, 'onChange' | 'value'> {
  value: string
  onValueChange: (value: string) => void
  sanitize: (raw: string) => string
}

export function SanitizedInput({ value, onValueChange, sanitize, ...props }: SanitizedInputProps): React.JSX.Element {
  return (
    <Input
      data-slot="sanitized-input"
      value={value}
      onChange={event => onValueChange(sanitize(event.target.value))}
      {...props}
    />
  )
}
