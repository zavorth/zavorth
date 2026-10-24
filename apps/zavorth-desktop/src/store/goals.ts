import { atom } from 'nanostores'
import { keyedTimeouts } from '@/lib/keyed-timeouts'
import { $gateway } from './gateway'
import { isSessionGone, isSessionGoneForBackgroundPolling, markSessionGone } from './runtime-gone'
import { ambientRequestFor } from './session-gone-latch'
import { requestForOwnedSession } from './session-states'

export type GoalStatus = 'active' | 'done' | 'paused' | 'waiting'

export interface SessionGoal {
  detail?: string
  status: GoalStatus
  title: string
  updatedAt: number
}

export const $goalsBySession = atom<Record<string, SessionGoal>>({})

const GOAL_COMPLETION_RETENTION_MS = 8_000
const activeGoalTimers = keyedTimeouts()

export function setSessionGoal(sessionId: string, goalRecord: SessionGoal): void {
  if (!sessionId) {
    return
  }

  activeGoalTimers.cancel(sessionId)
  $goalsBySession.set({ ...$goalsBySession.get(), [sessionId]: goalRecord })

  if (goalRecord.status === 'done') {
    activeGoalTimers.schedule(sessionId, GOAL_COMPLETION_RETENTION_MS, () => {
      clearSessionGoal(sessionId)
    })
  }
}

export function clearSessionGoal(sessionId: string): void {
  activeGoalTimers.cancel(sessionId)

  const activeGoalsMap = $goalsBySession.get()
  if (!(sessionId in activeGoalsMap)) {
    return
  }

  const { [sessionId]: _removed, ...retainedGoals } = activeGoalsMap
  $goalsBySession.set(retainedGoals)
}

const sanitizeText = (str: string): string => str.replace(/\r/g, '').trim()
const getLeadingLine = (str: string): string => sanitizeText(str).split('\n')[0]?.trim() ?? ''

function extractTitleWithRegex(lineText: string, extractionPattern: RegExp): string {
  return (lineText.match(extractionPattern)?.[1] ?? '').trim()
}

function parseGoalFromRawOutput(
  rawOutput: string,
  existingGoal?: SessionGoal
): SessionGoal | null | undefined {
  const sanitizedContent = sanitizeText(rawOutput)
  const headerLine = getLeadingLine(sanitizedContent)

  if (!headerLine) {
    return undefined
  }

  if (
    /^No active goal\b/i.test(headerLine) ||
    /^No goal (?:set|to resume)\b/i.test(headerLine) ||
    /^✓ Goal cleared\b/i.test(headerLine)
  ) {
    return null
  }

  const timestamp = Date.now()
  const matchedSet = extractTitleWithRegex(headerLine, /^⊙ Goal set(?:\s*\([^)]*\))?:\s*(.+)$/)
  const matchedActive = extractTitleWithRegex(headerLine, /^⊙ Goal\s*\([^)]*active[^)]*\):\s*(.+)$/)
  const matchedResume = extractTitleWithRegex(headerLine, /^▶ Goal resumed:\s*(.+)$/)

  const resolvedActiveTitle = matchedSet || matchedActive || matchedResume
  if (resolvedActiveTitle) {
    return {
      status: 'active',
      title: resolvedActiveTitle,
      updatedAt: timestamp
    }
  }

  const matchedWaiting = extractTitleWithRegex(headerLine, /^⏳ Goal\s*\([^)]*(?:parked|active)[^)]*\):\s*(.+)$/)
  if (matchedWaiting) {
    return {
      status: 'waiting',
      title: matchedWaiting,
      updatedAt: timestamp
    }
  }

  const matchedPaused = extractTitleWithRegex(headerLine, /^⏸ Goal(?:\s*\([^)]*\)| paused)?:\s*(.+)$/)
  if (matchedPaused) {
    return {
      status: 'paused',
      title: matchedPaused,
      updatedAt: timestamp
    }
  }

  const matchedDone = extractTitleWithRegex(headerLine, /^✓ Goal done\s*\([^)]*\):\s*(.+)$/)
  if (matchedDone) {
    return {
      status: 'done',
      title: matchedDone,
      updatedAt: timestamp
    }
  }

  if (/^↻ Continuing toward goal\b/i.test(headerLine)) {
    return {
      detail: headerLine.replace(/^↻\s*/, ''),
      status: 'active',
      title: existingGoal?.title || 'Standing goal',
      updatedAt: timestamp
    }
  }

  if (/^⏳ Goal parked\b/i.test(headerLine)) {
    return {
      detail: headerLine.replace(/^⏳\s*/, ''),
      status: 'waiting',
      title: existingGoal?.title || 'Standing goal',
      updatedAt: timestamp
    }
  }

  if (/^⏸ Goal paused\b/i.test(headerLine)) {
    return {
      detail: headerLine.replace(/^⏸\s*/, ''),
      status: 'paused',
      title: existingGoal?.title || 'Standing goal',
      updatedAt: timestamp
    }
  }

  if (/^✓ Goal achieved\b/i.test(headerLine)) {
    return {
      detail: headerLine.replace(/^✓\s*/, ''),
      status: 'done',
      title: existingGoal?.title || 'Standing goal',
      updatedAt: timestamp
    }
  }

  return undefined
}

export function applyGoalStatusText(
  sessionId: string,
  rawStatusText: string,
  options?: { hydrate?: boolean }
): void {
  if (!sessionId) {
    return
  }

  const evaluatedGoal = parseGoalFromRawOutput(rawStatusText, $goalsBySession.get()[sessionId])

  if (evaluatedGoal === null) {
    clearSessionGoal(sessionId)
  } else if (evaluatedGoal) {
    if (options?.hydrate && evaluatedGoal.status === 'done') {
      clearSessionGoal(sessionId)
      return
    }

    setSessionGoal(sessionId, evaluatedGoal)
  }
}

export async function refreshSessionGoal(sessionId: string): Promise<void> {
  const currentGateway = $gateway.get()

  if (!sessionId || !currentGateway || isSessionGone(sessionId)) {
    return
  }

  try {
    const outcome = await requestForOwnedSession<{ output?: string }>(
      sessionId,
      ambientRequestFor(currentGateway),
      'slash.exec',
      { command: 'goal status', session_id: sessionId }
    )

    applyGoalStatusText(sessionId, outcome?.output ?? '', { hydrate: true })
  } catch (rejection) {
    if (isSessionGoneForBackgroundPolling(rejection)) {
      markSessionGone(sessionId)
    }
  }
}
