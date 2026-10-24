/**
 * Zavorth Dropdown Menu Header Trigger.
 * Compact button trigger for titlebar dropdown menus and workspace switches.
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { cn } from '@/lib/utils'

export type TitleMenuTriggerProps = Omit<React.ComponentProps<typeof Button>, 'children' | 'size' | 'variant'> & {
  children: React.ReactNode
}

export function TitleMenuTrigger({
  children,
  className,
  ...props
}: TitleMenuTriggerProps): React.JSX.Element {
  return (
    <Button
      type="button"
      variant="ghost"
      data-slot="title-menu-trigger"
      className={cn(
        'pointer-events-auto flex h-6 min-w-0 max-w-full gap-1 overflow-hidden border border-transparent bg-transparent px-2 py-0 text-(--ui-text-secondary) hover:border-(--ui-stroke-tertiary) hover:bg-(--ui-control-hover-background) hover:text-foreground data-[state=open]:border-(--ui-stroke-tertiary) data-[state=open]:bg-(--ui-control-active-background) [-webkit-app-region:no-drag]',
        className
      )}
      {...props}
    >
      <span className="min-w-0 flex-1 truncate text-[0.75rem] font-medium leading-none">{children}</span>
      <Codicon name="chevron-down" size="0.8125rem" className="shrink-0 text-(--ui-text-tertiary)" />
    </Button>
  )
}
