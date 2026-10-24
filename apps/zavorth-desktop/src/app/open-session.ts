import type { WorkspaceMode } from '@/contrib/types'
import { $activeSessionId, $selectedStoredSessionId, markSessionRead } from '@/store/session'
import type { SessionProfileRoute } from '@/store/session-request-router'
import {
  focusedSessionNeedsRoute,
  focusOpenSession,
  openSessionTile,
  reuseBlankDraftTile,
  setSessionTileWorkspaceScope
} from '@/store/session-states'
import { canOpenSessionWindow, openSessionInNewWindow } from '@/store/windows'

import { $workspaceIsPage, sessionRoute } from './routes'

export type OpenSessionIntent = 'in-place' | 'main' | 'stack' | 'tab' | 'window'

export type OpenSessionNavigate = (to: string, options?: { replace?: boolean }) => void

export interface OpenSessionWorkspaceScope {
  ownerRoute?: SessionProfileRoute
  workspaceMode: WorkspaceMode
  workspaceOwnerKey?: string
  workspaceTabTitle?: string
}

export function mainChatOccupied(
  activeSessionId: string | null,
  selectedStoredSessionId: string | null
): boolean {
  return Boolean(activeSessionId || selectedStoredSessionId)
}

export function openSessionIntentFromModifiers(
  event?: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean } | null,
  base: OpenSessionIntent = 'in-place'
): OpenSessionIntent {
  if (!event) {
    return base
  }

  const hasModifier = Boolean(event.metaKey || event.ctrlKey)
  if (hasModifier && event.shiftKey) {
    return 'window'
  }

  if (hasModifier) {
    return 'tab'
  }

  return base
}

export function openSession(
  storedSessionId: string,
  navigate: OpenSessionNavigate,
  intent: OpenSessionIntent = 'in-place',
  workspaceScope: OpenSessionWorkspaceScope = { workspaceMode: 'sessions' }
): void {
  if (!storedSessionId) {
    return
  }

  markSessionRead(storedSessionId)
  setSessionTileWorkspaceScope(storedSessionId, workspaceScope)
  const scopedBotWorkspace = workspaceScope.workspaceMode === 'bots' ? workspaceScope : undefined

  let targetIntent: OpenSessionIntent = intent

  if (targetIntent === 'window') {
    if (canOpenSessionWindow()) {
      void openSessionInNewWindow(storedSessionId)
      return
    }
    targetIntent = 'tab'
  }

  if (targetIntent === 'main') {
    navigate(sessionRoute(storedSessionId))
    return
  }

  let consumeBlankDraft = false
  if (targetIntent === 'stack') {
    consumeBlankDraft = mainChatOccupied($activeSessionId.get(), $selectedStoredSessionId.get())
    targetIntent = consumeBlankDraft ? 'tab' : 'in-place'
  }

  if (targetIntent === 'tab') {
    const focusedTile = focusOpenSession(storedSessionId, workspaceScope)
    if (focusedTile) {
      if (focusedSessionNeedsRoute(focusedTile, $workspaceIsPage.get())) {
        navigate(sessionRoute(storedSessionId))
      }
      return
    }

    if (consumeBlankDraft) {
      const reused = scopedBotWorkspace
        ? reuseBlankDraftTile(storedSessionId, scopedBotWorkspace)
        : reuseBlankDraftTile(storedSessionId)

      if (reused) {
        return
      }
    }

    if (scopedBotWorkspace) {
      openSessionTile(storedSessionId, 'center', undefined, undefined, scopedBotWorkspace)
    } else {
      openSessionTile(storedSessionId, 'center')
    }

    focusOpenSession(storedSessionId, workspaceScope)
    return
  }

  const focusedTarget = focusOpenSession(storedSessionId, workspaceScope)
  if (focusedSessionNeedsRoute(focusedTarget, $workspaceIsPage.get())) {
    navigate(sessionRoute(storedSessionId))
  }
}
