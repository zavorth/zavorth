/**
 * Zavorth Centered Empty State View.
 * Renders consistent empty feedback across workbench panes and lists.
 */

import * as React from 'react'

import { cn } from '@/lib/utils'

export interface EmptyStateProps {
  title: string
  description?: string
  className?: string
}

export function EmptyState({ title, description, className }: EmptyStateProps): React.JSX.Element {
  return (
    <div data-slot="empty-state" className={cn('grid min-h-48 place-items-center text-center', className)}>
      <div>
        <div className="text-sm font-medium">{title}</div>
        {description && <div className="mt-1 text-xs text-muted-foreground">{description}</div>}
      </div>
    </div>
  )
}
