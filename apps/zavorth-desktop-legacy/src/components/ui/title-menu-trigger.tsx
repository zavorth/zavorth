import type * as React from 'react'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { cn } from '@/lib/utils'

export function TitleMenuTrigger({
  children,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, 'children' | 'size' | 'variant'> & {
  children: React.ReactNode
}) {
  return (
    <Button
      className={cn(
        'pointer-events-auto flex h-6 min-w-0 max-w-full gap-1.5 overflow-hidden rounded-lg border border-transparent bg-transparent px-2 py-0 text-muted-foreground transition-all hover:border-white/10 hover:bg-white/5 hover:text-foreground data-[state=open]:border-white/15 data-[state=open]:bg-white/10 [-webkit-app-region:no-drag]',
        className
      )}
      type="button"
      variant="ghost"
      {...props}
    >
      <span className="min-w-0 flex-1 truncate text-xs font-medium leading-none">{children}</span>
      <Codicon className="shrink-0 text-muted-foreground/70" name="chevron-down" size="0.8125rem" />
    </Button>
  )
}
