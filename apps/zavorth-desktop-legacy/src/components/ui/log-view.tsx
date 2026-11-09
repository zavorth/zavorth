import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

export function LogView({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'overflow-auto rounded-xl border border-white/10 bg-black/20 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words text-muted-foreground backdrop-blur-md',
        className
      )}
      data-selectable-text="true"
      {...props}
    />
  )
}
