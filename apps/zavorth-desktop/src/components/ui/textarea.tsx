/**
 * Zavorth Multiline Textarea Component.
 * Desktop form-control text area with tokenized borders and sizing.
 */

import * as React from 'react'

import { cn } from '@/lib/utils'

import { type ControlVariantProps, controlVariants } from './control'

export type TextareaProps = React.ComponentProps<'textarea'> & ControlVariantProps

export function Textarea({ className, size, ...props }: TextareaProps): React.JSX.Element {
  return (
    <textarea
      data-slot="textarea"
      autoCapitalize="off"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      className={cn(controlVariants({ size }), 'min-h-16', className)}
      {...props}
    />
  )
}
