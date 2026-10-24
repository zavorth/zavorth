/**
 * Zavorth Paginated Navigation System.
 * Accessible controls for navigating paginated lists and catalogs.
 */

import * as React from 'react'

import { Codicon } from '@/components/ui/codicon'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

export function Pagination({ className, ...props }: React.ComponentProps<'nav'>): React.JSX.Element {
  const { t } = useI18n()

  return (
    <nav
      data-slot="pagination"
      aria-label={t.ui.pagination.label}
      className={cn('mx-auto flex w-full justify-center', className)}
      {...props}
    />
  )
}

export function PaginationContent({ className, ...props }: React.ComponentProps<'ul'>): React.JSX.Element {
  return (
    <ul data-slot="pagination-content" className={cn('flex h-5 flex-row items-center gap-0.5', className)} {...props} />
  )
}

export function PaginationItem({ className, ...props }: React.ComponentProps<'li'>): React.JSX.Element {
  return <li data-slot="pagination-item" className={cn('flex h-5 items-center', className)} {...props} />
}

export interface PaginationButtonProps extends React.ComponentProps<'button'> {
  isActive?: boolean
}

export function PaginationButton({ className, isActive, ...props }: PaginationButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      data-slot="pagination-button"
      data-active={isActive}
      aria-current={isActive ? 'page' : undefined}
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded border border-transparent px-1 text-[0.6875rem] leading-none tabular-nums transition-colors disabled:pointer-events-none disabled:opacity-45',
        isActive
          ? 'border-border bg-background text-foreground shadow-xs'
          : 'text-muted-foreground hover:bg-accent hover:text-foreground',
        className
      )}
      {...props}
    />
  )
}

export function PaginationPrevious({ className, ...props }: React.ComponentProps<'button'>): React.JSX.Element {
  const { t } = useI18n()

  return (
    <button
      type="button"
      data-slot="pagination-previous"
      aria-label={t.ui.pagination.previousAria}
      className={cn(
        'inline-flex h-5 items-center justify-center gap-0.5 rounded border border-transparent px-1 text-[0.6875rem] leading-none text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-45',
        className
      )}
      {...props}
    >
      <Codicon name="chevron-left" size="0.75rem" />
      <span>{t.ui.pagination.previous}</span>
    </button>
  )
}

export function PaginationNext({ className, ...props }: React.ComponentProps<'button'>): React.JSX.Element {
  const { t } = useI18n()

  return (
    <button
      type="button"
      data-slot="pagination-next"
      aria-label={t.ui.pagination.nextAria}
      className={cn(
        'inline-flex h-5 items-center justify-center gap-0.5 rounded border border-transparent px-1 text-[0.6875rem] leading-none text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-45',
        className
      )}
      {...props}
    >
      <span>{t.ui.pagination.next}</span>
      <Codicon name="chevron-right" size="0.75rem" />
    </button>
  )
}

export function PaginationEllipsis({ className, ...props }: React.ComponentProps<'span'>): React.JSX.Element {
  return (
    <span
      aria-hidden
      data-slot="pagination-ellipsis"
      className={cn('flex size-5 items-center justify-center', className)}
      {...props}
    >
      <Codicon name="ellipsis" size="0.75rem" />
    </span>
  )
}
