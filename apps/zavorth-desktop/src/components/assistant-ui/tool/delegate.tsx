'use client'

import { useStore } from '@nanostores/react'
import { type FC, type ReactNode, useMemo } from 'react'

import { useSessionView } from '@/app/chat/session-view'
import { useElapsedSeconds } from '@/components/chat/activity-timer'
import { ActivityTimerText } from '@/components/chat/activity-timer-text'
import { SCAFFOLD_GLYPH_CLASS, SCAFFOLD_LABEL_CLASS, SCAFFOLD_META_CLASS } from '@/components/chat/scaffold-row'
import { Codicon } from '@/components/ui/codicon'
import { FadeText } from '@/components/ui/fade-text'
import { GlyphSpinner } from '@/components/ui/glyph-spinner'
import { useI18n } from '@/i18n'
import { AlertCircle, CheckCircle2 } from '@/lib/icons'
import { displayModelName } from '@/lib/model-status-label'
import { useSessionSlice } from '@/lib/use-session-slice'
import { cn } from '@/lib/utils'
import { $subagentsBySession } from '@/store/subagents'
import { openSessionInNewWindow } from '@/store/windows'

import {
  type DelegateRow,
  delegateRowsFromCall,
  type DelegateRowStatus,
  isDelegateRowLive,
  mergeDelegateRows
} from './delegate-model'
import { formatDurationSeconds, type ToolPart } from './fallback-model'
import { ToolRunTicker } from './run-ticker'

const TICKER_RENDER_DEPTH = 6

function renderStatusGlyph(status: DelegateRowStatus, label: string): ReactNode {
  if (isDelegateRowLive(status)) {
    return (
      <GlyphSpinner ariaLabel={label} className="size-3.5 text-[0.95rem] text-(--ui-text-tertiary)" spinner="breathe" />
    )
  }

  if (status === 'failed' || status === 'interrupted') {
    return <AlertCircle aria-label={label} className="size-3.5 text-destructive" />
  }

  if (status === 'dispatched') {
    return <span aria-hidden className="size-1.5 rounded-full bg-(--ui-text-tertiary)" />
  }

  return <CheckCircle2 aria-label={label} className="size-3.5 text-emerald-600/85 dark:text-emerald-400/85" />
}

function DelegateRowView({ row }: { row: DelegateRow }) {
  const { t } = useI18n()
  const copy = t.assistant.tool
  const { sessionId } = row
  const isLive = isDelegateRowLive(row.status)
  const elapsed = useElapsedSeconds(isLive, `delegate:${row.id}`)
  const activityItems = row.activity.slice(-TICKER_RENDER_DEPTH)

  const statusLabel = isLive
    ? copy.statusRunning
    : row.status === 'failed' || row.status === 'interrupted'
      ? copy.statusError
      : copy.statusDone

  const metaItems = [
    row.model ? displayModelName(row.model) : '',
    !isLive && row.durationSeconds ? formatDurationSeconds(row.durationSeconds) : ''
  ].filter(Boolean)

  const handleOpenSession = sessionId ? () => void openSessionInNewWindow(sessionId, { watch: true }) : undefined

  return (
    <div
      className="grid min-w-0 max-w-full gap-0.5 rounded-xl border border-(--ui-stroke-tertiary) px-3 py-2"
      data-conversation-scaffold=""
    >
      <div className="flex min-w-0 max-w-full items-center gap-1.5">
        <span className={SCAFFOLD_GLYPH_CLASS}>{renderStatusGlyph(row.status, statusLabel)}</span>
        <button
          className={cn(
            SCAFFOLD_LABEL_CLASS,
            'min-w-0 truncate text-left transition-colors',
            handleOpenSession
              ? 'hover:text-foreground focus-visible:text-foreground focus-visible:outline-none'
              : 'cursor-default'
          )}
          disabled={!handleOpenSession}
          onClick={handleOpenSession}
          type="button"
        >
          {row.goal}
        </button>
        {metaItems.length > 0 && <span className={SCAFFOLD_META_CLASS}>{metaItems.join(' · ')}</span>}
        {isLive && <ActivityTimerText className={cn(SCAFFOLD_META_CLASS, 'ml-auto')} seconds={elapsed} />}
        <Codicon className="ml-auto shrink-0 text-(--conversation-scaffold-text)" name="agent" size="0.625rem" />
      </div>
      {activityItems.length > 0 && (
        <div className="min-w-0 max-w-full pl-5">
          <ToolRunTicker>
            {activityItems.map((text, index) => (
              <FadeText
                className={cn(SCAFFOLD_LABEL_CLASS, 'text-(--conversation-scaffold-meta)', isLive && 'shimmer')}
                key={`${row.id}:${index}`}
              >
                {text}
              </FadeText>
            ))}
          </ToolRunTicker>
        </div>
      )}
    </div>
  )
}

export const DelegateTool: FC<Pick<ToolPart, 'args' | 'result' | 'toolCallId'>> = ({ args, result, toolCallId }) => {
  const sessionId = useStore(useSessionView().$runtimeId)
  const activeSubagents = useSessionSlice($subagentsBySession, sessionId)

  const delegateRows = useMemo(
    () => mergeDelegateRows(delegateRowsFromCall(args, result, toolCallId), activeSubagents, toolCallId),
    [args, activeSubagents, result, toolCallId]
  )

  if (delegateRows.length === 0) {
    return null
  }

  return (
    <div className="grid min-w-0 gap-(--tool-row-gap)" data-delegate-card="" data-slot="tool-block">
      {delegateRows.map(row => (
        <DelegateRowView key={row.id} row={row} />
      ))}
    </div>
  )
}
