import { computed, type ReadableAtom } from 'nanostores'
import { $subagentsBySession, activeSubagentCount, type SubagentProgress } from './subagents'

export interface BackgroundResume {
  readonly count: number
}

export class BackgroundDelegationCoordinator {
  public static calculateActiveCount(subagentsRecord: Record<string, SubagentProgress[]>, sessionId: string | null): number {
    if (!sessionId) {
      return 0
    }
    const sessionWorkers = subagentsRecord[sessionId] ?? []
    return activeSubagentCount(sessionWorkers)
  }

  public static createResumeAtom(sessionId: string | null): ReadableAtom<BackgroundResume | null> {
    const $activeWorkers = computed($subagentsBySession, mapping =>
      BackgroundDelegationCoordinator.calculateActiveCount(mapping, sessionId)
    )

    return computed($activeWorkers, workerCount => {
      if (workerCount <= 0) {
        return null
      }
      return { count: workerCount }
    })
  }
}

export function sessionBackgroundResume(sessionId: null | string): ReadableAtom<BackgroundResume | null> {
  return BackgroundDelegationCoordinator.createResumeAtom(sessionId)
}
