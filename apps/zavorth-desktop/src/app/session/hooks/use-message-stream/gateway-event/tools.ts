import { reportFirstBuildToolComplete } from '@/components/onboarding-chat/first-build'
import { invalidateSlashCompletions } from '@/lib/slash-completion-cache'
import { refreshBackgroundProcesses } from '@/store/composer-status'
import { flashPetActivity, setPetActivity } from '@/store/pet'
import { pruneDelegateFallbackSubagents, upsertSubagent } from '@/store/subagents'
import { reportMcpToolResult } from '@/store/suggestion-providers/repair'
import { invalidateSkillSuggestionIndex } from '@/store/suggestion-providers/skill'
import { restoreSessionTodosFromSnapshot } from '@/store/todos'
import { recordToolDiff } from '@/store/tool-diffs'
import { setSessionDraftingTool } from '@/store/tool-drafting'
import { notifyWorkspaceChanged, toolChangedPath, toolMayMutateFiles } from '@/store/workspace-events'

import { SUBAGENT_EVENT_TYPES, toTodoPayload } from '../utils'

import type { GatewayEventContext } from './types'

export function handleToolEvent(context: GatewayEventContext): boolean {
  const { deps, event, payload, sessionId, isActiveEvent, occurredAt } = context
  const { flushQueuedDeltas, nativeSubagentSessionsRef, sessionInterrupted, updateSessionState, upsertToolCall } = deps

  if (event.type === 'todo.updated') {
    if (sessionId && !sessionInterrupted(sessionId)) {
      restoreSessionTodosFromSnapshot(sessionId, payload, true)
    }
    return true
  }

  if (event.type === 'tool.generating') {
    if (!sessionId || sessionInterrupted(sessionId)) {
      return true
    }

    const toolName = typeof payload?.name === 'string' ? payload.name : ''
    setSessionDraftingTool(sessionId, toolName)

    if (isActiveEvent) {
      setPetActivity({ reasoning: false, toolRunning: true })
    }
    return true
  }

  if (event.type === 'tool.start') {
    if (!sessionId) {
      return true
    }

    flushQueuedDeltas(sessionId)
    upsertToolCall(sessionId, toTodoPayload(payload) ?? payload, 'running', event.type, occurredAt)

    if (isActiveEvent) {
      setPetActivity({ reasoning: false, toolRunning: true })
    }
    return true
  }

  if (event.type === 'tool.complete') {
    if (sessionId) {
      flushQueuedDeltas(sessionId)
      upsertToolCall(sessionId, toTodoPayload(payload) ?? payload, 'complete', event.type, occurredAt)
      reportFirstBuildToolComplete(sessionId)

      if (isActiveEvent) {
        setPetActivity({ toolRunning: false })

        if (payload?.error) {
          flashPetActivity({ error: true })
        }
      }

      updateSessionState(sessionId, state => (state.needsInput ? { ...state, needsInput: false } : state))

      if (!sessionInterrupted(sessionId) && (payload?.name === 'terminal' || payload?.name === 'process')) {
        void refreshBackgroundProcesses(sessionId)
      }
    }

    if (payload?.name === 'skill_manage') {
      invalidateSlashCompletions()
      invalidateSkillSuggestionIndex()
    }

    if (sessionId && typeof payload?.name === 'string' && payload.name.startsWith('mcp__')) {
      const errorDetail = [payload.error, payload.result]
        .filter((part): part is string => typeof part === 'string')
        .join(' ')

      reportMcpToolResult(sessionId, payload.name, Boolean(payload.error), errorDetail)
    }

    if (typeof payload?.inline_diff === 'string' && payload.inline_diff.trim()) {
      recordToolDiff(payload.tool_id || payload.name || '', payload.inline_diff)
    }

    if (payload && toolMayMutateFiles(payload)) {
      notifyWorkspaceChanged(toolChangedPath(payload))
    }

    return true
  }

  if (SUBAGENT_EVENT_TYPES.has(event.type)) {
    if (sessionId && payload && !sessionInterrupted(sessionId)) {
      if (!nativeSubagentSessionsRef.current.has(sessionId)) {
        pruneDelegateFallbackSubagents(sessionId)
      }

      nativeSubagentSessionsRef.current.add(sessionId)
      upsertSubagent(
        sessionId,
        payload as Record<string, unknown>,
        event.type === 'subagent.spawn_requested' || event.type === 'subagent.start',
        event.type
      )
    }
    return true
  }

  return false
}
