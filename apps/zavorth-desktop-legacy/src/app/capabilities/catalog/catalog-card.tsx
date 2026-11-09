import type { FC, ReactNode } from 'react'
import { memo } from 'react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface EcosystemCardViewProps {
  id: string
  title: string
  subtitle: string
  badgeLabel?: string
  statusBadge?: ReactNode
  operational: boolean
  tags: readonly string[]
  icon: ReactNode
  actionLabel?: string
  onAction?: () => void
  onClick?: () => void
}

export const EcosystemCardView: FC<EcosystemCardViewProps> = memo(({
  id,
  title,
  subtitle,
  badgeLabel,
  statusBadge,
  operational,
  tags,
  icon,
  actionLabel = 'Configure',
  onAction,
  onClick
}) => {
  return (
    <div
      className={cn(
        'zavorth-bento-card group flex flex-col justify-between p-4 cursor-pointer',
        !operational && 'opacity-75'
      )}
      data-capability-id={id}
      onClick={onClick}
      role="article"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-[var(--machine-accent)] group-hover:border-[var(--machine-accent)]/40 group-hover:bg-[var(--machine-accent)]/15 transition-colors">
            {icon}
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-semibold tracking-tight text-foreground group-hover:text-[var(--machine-accent)] transition-colors">
                {title}
              </h4>
              {badgeLabel && (
                <span className="rounded-md border border-[var(--machine-accent)]/30 bg-[var(--machine-accent)]/10 px-1.5 py-0.5 text-[0.625rem] font-medium text-[var(--machine-accent)]">
                  {badgeLabel}
                </span>
              )}
            </div>
            <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              {subtitle}
            </p>
          </div>
        </div>

        {statusBadge}
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-white/5 pt-3">
        <div className="flex flex-wrap gap-1">
          {tags.slice(0, 3).map(tag => (
            <span
              className="rounded bg-white/5 px-1.5 py-0.5 text-[0.625rem] text-muted-foreground"
              key={tag}
            >
              #{tag}
            </span>
          ))}
        </div>

        {onAction && (
          <Button
            className="h-7 px-2.5 text-xs border-white/10 bg-white/5 hover:border-[var(--machine-accent)]/40 hover:bg-[var(--machine-accent)]/20 hover:text-foreground"
            onClick={e => {
              e.stopPropagation()
              onAction()
            }}
            size="sm"
            variant="outline"
          >
            {actionLabel}
          </Button>
        )}
      </div>
    </div>
  )
})

EcosystemCardView.displayName = 'EcosystemCardView'
