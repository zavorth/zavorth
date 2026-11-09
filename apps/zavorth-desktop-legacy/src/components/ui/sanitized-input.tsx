import type * as React from 'react'

import { Input } from './input'

interface SanitizedInputProps extends Omit<React.ComponentProps<typeof Input>, 'onChange' | 'value'> {
  onValueChange: (value: string) => void
  sanitize: (raw: string) => string
  value: string
}

export function SanitizedInput({ onValueChange, sanitize, value, ...props }: SanitizedInputProps) {
  return (
    <Input
      {...props}
      onChange={event => onValueChange(sanitize(event.target.value))}
      value={value}
    />
  )
}
