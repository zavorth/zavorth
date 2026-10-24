import { $projects, $projectTree } from '@/store/projects'
import {
  $activeSessionId,
  $awaitingResponse,
  $busy,
  $cronSessions,
  $currentCwd,
  $currentUsage,
  $gatewayState,
  $messages,
  $messagingSessions,
  $selectedStoredSessionId,
  $sessions,
  $sessionsLoading
} from '@/store/session'
import {
  $attentionSessionIds,
  $focusedRuntimeId,
  $focusedSessionState,
  $focusedStoredSessionId,
  $sessionStates,
  $sessionTiles,
  $stalledSessionIds,
  $workingSessionIds
} from '@/store/session-states'

import { watchAtom } from './atom-churn'

const STREAMING_CORE = {
  $awaitingResponse,
  $busy,
  $messages,
  $sessionStates
}

const STREAMING_DERIVED = {
  $attentionSessionIds,
  $currentUsage,
  $focusedRuntimeId,
  $focusedSessionState,
  $focusedStoredSessionId,
  $stalledSessionIds,
  $workingSessionIds
}

const SIDEBAR_STATE = {
  $activeSessionId,
  $cronSessions,
  $currentCwd,
  $gatewayState,
  $messagingSessions,
  $projects,
  $projectTree,
  $selectedStoredSessionId,
  $sessions,
  $sessionsLoading,
  $sessionTiles
}

export function watchSessionAtoms(): void {
  const categories = [STREAMING_CORE, STREAMING_DERIVED, SIDEBAR_STATE]
  for (const group of categories) {
    for (const [storeName, atomInstance] of Object.entries(group)) {
      watchAtom(storeName, atomInstance)
    }
  }
}
