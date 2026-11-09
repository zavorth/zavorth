import * as React from 'react'

import { cn } from '@/lib/utils'

import { type ControlVariantProps, controlVariants } from './control'

export type InputProps = Omit<React.ComponentProps<'input'>, 'prefix' | 'size' | 'suffix'> &
  ControlVariantProps & {
    containerClassName?: string
    prefix?: React.ReactNode
    suffix?: React.ReactNode
  }

function Input({ className, containerClassName, prefix, size, suffix, type, ...props }: InputProps) {
  const hasAdornment = prefix != null || suffix != null

  const inputElement = (
    <input
      autoCapitalize="off"
      autoComplete="off"
      autoCorrect="off"
      className={cn(
        hasAdornment
          ? 'min-w-0 flex-1 border-0 bg-transparent p-0 text-xs leading-4 text-foreground outline-none placeholder:text-muted-foreground'
          : controlVariants({ size }),
        'selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-xs file:font-medium file:text-foreground',
        className
      )}
      data-slot="input"
      spellCheck={false}
      type={type}
      {...props}
    />
  )

  if (!hasAdornment) {
    return inputElement
  }

  return (
    <div
      className={cn(
        controlVariants({ size }),
        'inline-flex items-center gap-1.5',
        props.disabled && 'cursor-not-allowed opacity-50',
        containerClassName
      )}
      data-slot="input-group"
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

export { Input }
