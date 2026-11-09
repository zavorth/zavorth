import { useState } from 'react'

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

export interface SubagentSectionProps {
  sessionId: string
}

export function SubagentSection({ sessionId }: SubagentSectionProps) {
  const { t } = useI18n()
  const sessionSubagents = useSessionSlice($subagentsBySession, sessionId)
  const activeSubagents = sessionSubagents.filter(agent => agent.status === 'running' || agent.status === 'queued')
  const [currentTimestampMs, setCurrentTimestampMs] = useState(Date.now)
  const [activeSelectedAgentId, setActiveSelectedAgentId] = useState<string | null>(null)
  const [steeringDrafts, setSteeringDrafts] = useState<Record<string, string>>({})
  const hasActiveSubagents = activeSubagents.length > 0

  useViewedInterval(() => setCurrentTimestampMs(Date.now()), 1000, hasActiveSubagents)

  if (!hasActiveSubagents) {
    return null
  }

  const renderSubagentItemRow = (agentItem: SubagentProgress) => {
    const isRowExpanded = activeSelectedAgentId === agentItem.id
    const elapsedSeconds = Math.max(0, Math.floor((currentTimestampMs - agentItem.startedAt) / 1000))
    const latestStreamMessage = agentItem.stream.at(-1)?.text
    const fallbackMessage = agentItem.status === 'queued' ? t.agents.queued : t.agents.waitingActivity

    return (
      <StatusRow
        expanded={isRowExpanded}
        key={agentItem.id}
        leading={
          <GlyphSpinner
            ariaLabel={agentItem.status === 'queued' ? t.agents.queued : t.agents.running}
            className="text-(--ui-purple)"
            spinner="braille"
          />
        }
        onActivate={() => setActiveSelectedAgentId(isRowExpanded ? null : agentItem.id)}
        trailing={<ActivityTimerText className="shrink-0 text-[0.65rem]" seconds={elapsedSeconds} />}
        trailingVisible
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs text-(--ui-text-primary)">{agentItem.goal}</span>
          <span className="block truncate text-[0.68rem] text-(--ui-text-tertiary)">
            {latestStreamMessage || fallbackMessage}
          </span>
        </span>
      </StatusRow>
    )
  }

  const selectedSubagentDetail = activeSubagents.find(agent => agent.id === activeSelectedAgentId)

  return (
    <div className="composer-no-drag min-w-0" data-slot="composer-subagents">
      <StatusSection
        collapsedIndicator={
          <GlyphSpinner
            ariaLabel={activeSubagents.some(agent => agent.status === 'running') ? t.agents.running : t.agents.queued}
            className="text-(--ui-purple)"
            spinner="braille"
          />
        }
        icon={<Codicon className="text-(--ui-purple)" name="agent" size="0.8rem" />}
        label={t.statusStack.subagents(activeSubagents.length)}
      >
        <div className="max-h-[25vh] overflow-y-auto overscroll-y-auto">{activeSubagents.map(renderSubagentItemRow)}</div>
        {selectedSubagentDetail && (
          <div
            className="status-subagent-detail max-h-[25vh] overflow-y-auto overscroll-y-auto pr-3 py-2"
            data-slot="composer-subagent-detail"
          >
            <SubagentControls
              key={`${sessionId}:${selectedSubagentDetail.id}`}
              sessionId={sessionId}
              setText={draftText =>
                setSteeringDrafts(prev => ({ ...prev, [selectedSubagentDetail.id]: draftText }))
              }
              subagentId={selectedSubagentDetail.id}
              text={steeringDrafts[selectedSubagentDetail.id] ?? ''}
            />
            <SubagentRow node={{ ...selectedSubagentDetail, children: [] }} nowMs={currentTimestampMs} />
            <SubagentTranscript
              key={`tail:${sessionId}:${selectedSubagentDetail.id}`}
              sessionId={sessionId}
              subagentId={selectedSubagentDetail.id}
            />
          </div>
        )}
      </StatusSection>
    </div>
  )
}
