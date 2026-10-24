import { computed } from 'nanostores'
import { $subagentsBySession, activeSubagentCount } from './subagents'

export interface BackgroundResume {
  count: number
}

export function sessionBackgroundResume(sessionId: null | string) {
  const $count = computed($subagentsBySession, recordsBySession =>
    sessionId ? activeSubagentCount(recordsBySession[sessionId] ?? []) : 0
  )

  return computed($count, (count): BackgroundResume | null =>
    count ? { count } : null
  )
}
