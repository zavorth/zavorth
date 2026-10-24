/**
 * Zavorth Monospace Diagnostic Log Viewer.
 * Clean, bordered terminal and debug log text container.
 */

import type { ComponentProps } from 'react'
import * as React from 'react'

import { cn } from '@/lib/utils'

export function LogView({ className, ...props }: ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="log-view"
      data-selectable-text="true"
      className={cn(
        'overflow-auto rounded-lg border border-(--ui-stroke-tertiary) px-2.5 py-1.5 font-mono text-[0.6875rem] leading-[1.5] whitespace-pre-wrap break-words text-(--ui-text-tertiary)',
        className
      )}
      {...props}
    />
  )
}
