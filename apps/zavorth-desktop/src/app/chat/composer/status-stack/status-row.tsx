import { Fragment, memo, type ReactElement, type ReactNode } from 'react'

import { openAgentTerminal } from '@/app/right-sidebar/terminal/terminals'
import { StatusPendingIcon } from '@/components/chat/status-pending-icon'
import { StatusRow } from '@/components/chat/status-row'
import { Codicon } from '@/components/ui/codicon'
import { GlyphSpinner } from '@/components/ui/glyph-spinner'
import { type Translations, useI18n } from '@/i18n'
import { capitalize } from '@/lib/text'
import type { TodoStatus } from '@/lib/todos'
import { cn } from '@/lib/utils'
import type { ComposerStatusItem } from '@/store/composer-status'

const formatToolDescriptor = (rawName: string): string =>
  rawName.split('_').filter(Boolean).map(capitalize).join(' ') || rawName

const TODO_STATUS_ICONS: Record<Exclude<TodoStatus, 'in_progress' | 'pending'>, { icon: string; tone: string }> = {
  cancelled: { icon: 'circle-slash', tone: 'text-muted-foreground/45' },
  completed: { icon: 'pass-filled', tone: 'text-emerald-500/80' }
}

function resolveStatusLeadingSlot(item: ComposerStatusItem, translations: Translations['statusStack']): ReactNode {
  if (item.type === 'goal') {
    if (item.goalStatus === 'paused') {
      return <Codicon className="text-muted-foreground/60" name="debug-pause" size="0.8rem" />
    }
    if (item.goalStatus === 'done') {
      return <Codicon className="text-emerald-500/80" name="pass-filled" size="0.8rem" />
    }
    return (
      <GlyphSpinner
        ariaLabel={translations.running}
        className="text-[0.85rem] leading-none text-emerald-500/80"
        spinner="braille"
      />
    )
  }

  if (item.todoStatus === 'pending') {
    return <StatusPendingIcon />
  }

  if (item.todoStatus && item.todoStatus !== 'in_progress') {
    const glyphConfig = TODO_STATUS_ICONS[item.todoStatus]
    return <Codicon className={glyphConfig.tone} name={glyphConfig.icon} size="0.8rem" />
  }

  if (item.state === 'running') {
    return (
      <GlyphSpinner
        ariaLabel={translations.running}
        className="text-[0.85rem] leading-none text-muted-foreground/80"
        spinner="braille"
      />
    )
  }

  return (
    <span
      aria-hidden
      className={cn('size-1.5 rounded-full', item.state === 'failed' ? 'bg-destructive/80' : 'bg-emerald-500/70')}
    />
  )
}

interface StatusItemRowProps {
  item: ComposerStatusItem
  onDismiss?: (id: string) => void
  onOpen?: () => void
  onStop?: (id: string) => void
}

export const StatusItemRow = memo(function StatusItemRow({
  item,
  onDismiss,
  onOpen,
  onStop
}: StatusItemRowProps): ReactElement {
  const { t } = useI18n()
  const statusTranslations = t.statusStack
  const isFailed = item.state === 'failed'
  const isRunning = item.state === 'running'

  const activeAction =
    item.type === 'background'
      ? isRunning
        ? onStop && { label: statusTranslations.stop, onTrigger: () => onStop(item.id) }
        : onDismiss && { label: statusTranslations.dismiss, onTrigger: () => onDismiss(item.id) }
      : null

  const isNavigableSubagent = item.type === 'subagent' && Boolean(onOpen)

  const handleRowClick =
    item.type === 'background'
      ? () => openAgentTerminal(item.id, item.title)
      : isNavigableSubagent
        ? onOpen
        : undefined

  return (
    <Fragment>
      <StatusRow
        depth={Math.min(item.depth ?? 0, 4)}
        dismiss={activeAction ? { label: activeAction.label, onDismiss: activeAction.onTrigger } : undefined}
        leading={resolveStatusLeadingSlot(item, statusTranslations)}
        onActivate={handleRowClick}
        trailing={
          isNavigableSubagent ? (
            <Codicon aria-hidden className="text-muted-foreground/55" name="link-external" size="0.85rem" />
          ) : undefined
        }
      >
        <span
          className={cn(
            'min-w-0 flex-1 truncate text-[0.73rem] leading-4',
            isFailed
              ? 'text-destructive/90'
              : item.todoStatus && item.todoStatus !== 'in_progress'
                ? 'text-muted-foreground/75'
                : 'text-foreground/92'
          )}
        >
          {item.title}
        </span>
        {item.type === 'subagent' && item.currentTool && (
          <span className="shrink-0 truncate text-[0.62rem] leading-4 text-muted-foreground/70">
            {formatToolDescriptor(item.currentTool)}
          </span>
        )}
        {item.type === 'goal' && item.currentTool && (
          <span className="shrink-0 truncate text-[0.62rem] leading-4 text-muted-foreground/70">
            {item.currentTool}
          </span>
        )}
        {isFailed && typeof item.exitCode === 'number' && item.exitCode !== 0 && (
          <span className="shrink-0 rounded bg-destructive/15 px-1 text-[0.58rem] font-semibold text-destructive tabular-nums">
            {statusTranslations.exit(item.exitCode)}
          </span>
        )}
      </StatusRow>
    </Fragment>
  )
})
