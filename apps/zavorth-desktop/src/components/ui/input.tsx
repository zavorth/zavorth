/**
 * Zavorth Input Control Component.
 * Supports prefixes, suffixes, token groups, and desktop styling variants.
 */

import * as React from 'react'

import { cn } from '@/lib/utils'

import { type ControlVariantProps, controlVariants } from './control'

export type InputProps = Omit<React.ComponentProps<'input'>, 'size' | 'prefix' | 'suffix'> &
  ControlVariantProps & {
    prefix?: React.ReactNode
    suffix?: React.ReactNode
    containerClassName?: string
  }

export function Input({
  className,
  containerClassName,
  prefix,
  suffix,
  size,
  type,
  ...restProps
}: InputProps): React.JSX.Element {
  const isAdorned = prefix != null || suffix != null

  const inputElement = (
    <input
      data-slot="input"
      type={type}
      autoCapitalize="off"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      className={cn(
        isAdorned
          ? 'min-w-0 flex-1 border-0 bg-transparent p-0 text-xs leading-4 text-foreground outline-none placeholder:text-muted-foreground'
          : controlVariants({ size }),
        'selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-xs file:font-medium file:text-foreground',
        className
      )}
      {...restProps}
    />
  )

  if (!isAdorned) {
    return inputElement
  }

  return (
    <div
      data-slot="input-group"
      className={cn(
        controlVariants({ size }),
        'inline-flex items-center gap-1',
        restProps.disabled && 'cursor-not-allowed opacity-50',
        containerClassName
      )}
    >
      {prefix != null && (
        <span className="pointer-events-none shrink-0 select-none text-muted-foreground">{prefix}</span>
      )}
      {inputElement}
      {suffix != null && (
        <span className="pointer-events-none shrink-0 select-none text-muted-foreground">{suffix}</span>
      )}
    </div>
  )
}
