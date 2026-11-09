import './status-stack.css'
import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type Ref,
  type ReactElement
} from 'react'
import { cn } from '@/lib/utils'
import { StatusDismissButton } from './status-dismiss-button'

export interface StatusRowProps {
  children: ReactNode
  className?: string
  depth?: number
  dismiss?: { label: string; onDismiss: () => void }
  expanded?: boolean
  leading?: ReactNode
  onActivate?: (event: KeyboardEvent | MouseEvent) => void
  trailing?: ReactNode
  trailingVisible?: boolean
  ref?: Ref<HTMLDivElement>
  onContextMenu?: (event: MouseEvent) => void
}

export function StatusRow({
  children,
  className,
  depth = 0,
  dismiss,
  expanded,
  leading,
  onActivate,
  onContextMenu,
  ref,
  trailing,
  trailingVisible = false
}: StatusRowProps): ReactElement {
  return (
    <div
      aria-expanded={expanded}
      className={cn(
        'group/status-row status-row flex min-h-6 items-center gap-2 rounded-xl px-2 py-1 transition-colors',
        onActivate ? 'row-hover cursor-pointer' : 'hover:bg-white/5',
        className
      )}
      data-slot="status-row"
      data-status-icon={leading !== undefined ? '' : undefined}
      onClick={onActivate}
      onContextMenu={onContextMenu}
      onKeyDown={
        onActivate
          ? event => {
              if (
                event.target === event.currentTarget &&
                (event.key === 'Enter' || event.key === ' ')
              ) {
                event.preventDefault()
                onActivate(event)
              }
            }
          : undefined
      }
      ref={ref}
      role={onActivate ? 'button' : undefined}
      style={{ '--status-row-depth': depth } as CSSProperties}
      tabIndex={onActivate ? 0 : undefined}
    >
      {dismiss && (
        <span className="status-row-dismiss">
          <StatusDismissButton label={dismiss.label} onDismiss={dismiss.onDismiss} />
        </span>
      )}
      {leading !== undefined && (
        <span className="status-row-icon flex size-3.5 shrink-0 items-center justify-center">
          {leading}
        </span>
      )}
      <div className="status-row-content flex min-w-0 flex-1 items-center gap-2">
        {children}
      </div>
      {trailing && (
        <div
          className={cn(
            'status-row-actions flex shrink-0 items-center gap-0.5',
            !trailingVisible &&
              'opacity-0 group-hover/status-row:opacity-100 group-focus-within/status-row:opacity-100'
          )}
        >
          {trailing}
        </div>
      )}
    </div>
  )
}
