/**
 * Zavorth Error State & Boundary Feedback Presentation.
 * Unified error visual layout, icon, and contextual banners.
 */

import type { ReactNode } from 'react'
import * as React from 'react'

import { Codicon } from '@/components/ui/codicon'
import { AlertTriangle } from '@/lib/icons'
import { cn } from '@/lib/utils'

export function ErrorIcon({ className, size = '1.75rem' }: { className?: string; size?: string }): React.JSX.Element {
  return <Codicon className={cn('text-destructive', className)} name="error" size={size} />
}

export function ErrorBanner({ children, className }: { children: ReactNode; className?: string }): React.JSX.Element {
  return (
    <div
      role="alert"
      data-slot="error-banner"
      className={cn(
        'flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-[length:var(--conversation-caption-font-size)] leading-(--conversation-caption-line-height) text-destructive',
        className
      )}
    >
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
      <span className="min-w-0 whitespace-pre-wrap break-words">{children}</span>
    </div>
  )
}

export interface ErrorStateProps {
  children?: ReactNode
  className?: string
  description?: ReactNode
  icon?: ReactNode
  title: ReactNode
}

export function ErrorState({ children, className, description, icon, title }: ErrorStateProps): React.JSX.Element {
  return (
    <div data-slot="error-state" className={cn('grid gap-5', className)}>
      <div className="flex flex-col items-center gap-3 text-center">
        {icon ?? <ErrorIcon />}

        {typeof title === 'string' ? (
          <h2 className="text-center text-xl font-semibold tracking-tight">{title}</h2>
        ) : (
          title
        )}

        {typeof description === 'string' ? (
          <p className="max-w-prose text-center text-sm leading-5 text-muted-foreground">{description}</p>
        ) : (
          description
        )}
      </div>

      {children && <div className="grid gap-2">{children}</div>}
    </div>
  )
}
