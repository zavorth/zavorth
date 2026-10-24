/**
 * Zavorth Inline Text Tab Control.
 * Minimalist underlined text navigation trigger for auxiliary headers.
 */

import * as React from 'react'

import { cn } from '@/lib/utils'

export function TextTabMeta({ className, ...props }: React.ComponentProps<'span'>): React.JSX.Element {
  return <span data-slot="text-tab-meta" className={cn('text-[0.72em] font-normal text-(--ui-text-tertiary)', className)} {...props} />
}

export interface TextTabProps extends React.ComponentProps<'button'> {
  active?: boolean
}

export function TextTab({ active = false, children, className, type = 'button', ...props }: TextTabProps): React.JSX.Element {
  return (
    <button
      type={type}
      data-slot="text-tab"
      data-active={active}
      className={cn(
        'group/text-tab inline-flex h-7 items-center gap-1 bg-transparent px-1 text-[length:var(--conversation-caption-font-size)] font-medium text-(--ui-text-tertiary) transition-colors hover:bg-transparent hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring disabled:pointer-events-none disabled:opacity-50',
        active && 'text-foreground',
        className
      )}
      {...props}
    >
      {React.Children.map(children, child =>
        React.isValidElement(child) && child.type === TextTabMeta ? (
          child
        ) : (
          <span
            className={cn(
              'underline-offset-4 decoration-current/25',
              active ? 'underline' : 'group-hover/text-tab:underline'
            )}
          >
            {child}
          </span>
        )
      )}
    </button>
  )
}
