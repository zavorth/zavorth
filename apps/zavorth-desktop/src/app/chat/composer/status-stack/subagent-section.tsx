import { useState, type ReactElement } from 'react'

import { SubagentRow } from '@/app/agents'
import { ActivityTimerText } from '@/components/chat/activity-timer-text'
import { StatusRow } from '@/components/chat/status-row'
import { StatusSection } from '@/components/chat/status-section'
import { Codicon } from '@/components/ui/codicon'
import { GlyphSpinner } from '@/components/ui/glyph-spinner'
import { useViewedInterval } from '@/hooks/use-viewed-interval'
import { useI18n } from '@/i18n'
import { useSessionSlice } from '@/lib/use-session-slice'
import { $subagentsBySession, type SubagentProgress } from '@/store/subagents'

import { SubagentControls } from './subagent-controls'
import { SubagentTranscript } from './subagent-transcript'

interface SubagentSectionProps {
  sessionId: string
}

export function SubagentSection({ sessionId }: SubagentSectionProps): ReactElement | null {
  const { t } = useI18n()
  const agentTranslations = t.agents
  const subagentItems = useSessionSlice($subagentsBySession, sessionId)
  const activeSubagents = subagentItems.filter(
    item => item.status === 'running' || item.status === 'queued'
  )
  const [currentClockMs, setCurrentClockMs] = useState(Date.now)
  const [selectedSubagentId, setSelectedSubagentId] = useState<string | null>(null)
  const [promptDrafts, setPromptDrafts] = useState<Record<string, string>>({})
  const hasActiveSubagents = activeSubagents.length > 0

  useViewedInterval(() => setCurrentClockMs(Date.now()), 1000, hasActiveSubagents)

  if (!hasActiveSubagents) {
    return null
  }

  const renderSubagentItem = (item: SubagentProgress) => {
    const isSelected = selectedSubagentId === item.id
    const elapsedSeconds = Math.max(0, Math.floor((currentClockMs - item.startedAt) / 1000))
    const statusNote = item.stream.at(-1)?.text || (item.status === 'queued' ? agentTranslations.queued : agentTranslations.waitingActivity)

    return (
      <StatusRow
        expanded={isSelected}
        key={item.id}
        leading={
          <GlyphSpinner
            ariaLabel={item.status === 'queued' ? agentTranslations.queued : agentTranslations.running}
            className="text-(--ui-purple)"
            spinner="braille"
          />
        }
        onActivate={() => setSelectedSubagentId(isSelected ? null : item.id)}
        trailing={
          <ActivityTimerText
            className="shrink-0 text-[0.65rem]"
            seconds={elapsedSeconds}
          />
        }
        trailingVisible
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs text-(--ui-text-primary)">{item.goal}</span>
          <span className="block truncate text-[0.68rem] text-(--ui-text-tertiary)">
            {statusNote}
          </span>
        </span>
      </StatusRow>
    )
  }

  const focusedDetail = activeSubagents.find(item => item.id === selectedSubagentId)

  return (
    <div className="composer-no-drag min-w-0" data-slot="composer-subagents">
      <StatusSection
        collapsedIndicator={
          <GlyphSpinner
            ariaLabel={activeSubagents.some(item => item.status === 'running') ? agentTranslations.running : agentTranslations.queued}
            className="text-(--ui-purple)"
            spinner="braille"
          />
        }
        icon={<Codicon className="text-(--ui-purple)" name="agent" size="0.8rem" />}
        label={t.statusStack.subagents(activeSubagents.length)}
      >
        <div className="max-h-[25vh] overflow-y-auto overscroll-y-auto">
          {activeSubagents.map(renderSubagentItem)}
        </div>
        {focusedDetail && (
          <div
            className="status-subagent-detail max-h-[25vh] overflow-y-auto overscroll-y-auto pr-3 py-2"
            data-slot="composer-subagent-detail"
          >
            <SubagentControls
              key={`${sessionId}:${focusedDetail.id}`}
              sessionId={sessionId}
              setText={updatedText => setPromptDrafts(prev => ({ ...prev, [focusedDetail.id]: updatedText }))}
              subagentId={focusedDetail.id}
              text={promptDrafts[focusedDetail.id] ?? ''}
            />
            <SubagentRow node={{ ...focusedDetail, children: [] }} nowMs={currentClockMs} />
            <SubagentTranscript key={`tail:${sessionId}:${focusedDetail.id}`} sessionId={sessionId} subagentId={focusedDetail.id} />
          </div>
        )}
      </StatusSection>
    </div>
  )
}
