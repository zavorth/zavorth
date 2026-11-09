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

const GOAL_COMPLETION_RETENTION_MS = 8000
const sessionTimeoutCoordinator = keyedTimeouts()

export class GoalOutputParser {
  private static sanitizeText(rawString: string): string {
    return rawString.replace(/\r/g, '').trim()
  }

  private static extractFirstNonEmptyLine(body: string): string {
    return this.sanitizeText(body).split('\n')[0]?.trim() ?? ''
  }

  private static extractPatternCapture(line: string, pattern: RegExp): string {
    return (line.match(pattern)?.[1] ?? '').trim()
  }

  public static parseStatus(
    statusReport: string,
    existingGoal?: SessionGoal
  ): SessionGoal | null | undefined {
    const sanitizedBody = this.sanitizeText(statusReport)
    const primaryLine = this.extractFirstNonEmptyLine(sanitizedBody)

    if (!primaryLine) {
      return undefined
    }

    const isExplicitClear =
      /^No active goal\b/i.test(primaryLine) ||
      /^No goal (?:set|to resume)\b/i.test(primaryLine) ||
      /^✓ Goal cleared\b/i.test(primaryLine)

    if (isExplicitClear) {
      return null
    }

    const timestamp = Date.now()
    const titleFromSet = this.extractPatternCapture(primaryLine, /^⊙ Goal set(?:\s*\([^)]*\))?:\s*(.+)$/)
    const titleFromActive = this.extractPatternCapture(primaryLine, /^⊙ Goal\s*\([^)]*active[^)]*\):\s*(.+)$/)
    const titleFromResume = this.extractPatternCapture(primaryLine, /^▶ Goal resumed:\s*(.+)$/)

    const resolvedActiveTitle = titleFromSet || titleFromActive || titleFromResume
    if (resolvedActiveTitle) {
      return { status: 'active', title: resolvedActiveTitle, updatedAt: timestamp }
    }

    const titleFromWaiting = this.extractPatternCapture(primaryLine, /^⏳ Goal\s*\([^)]*(?:parked|active)[^)]*\):\s*(.+)$/)
    if (titleFromWaiting) {
      return { status: 'waiting', title: titleFromWaiting, updatedAt: timestamp }
    }

    const titleFromPaused = this.extractPatternCapture(primaryLine, /^⏸ Goal(?:\s*\([^)]*\)| paused)?:\s*(.+)$/)
    if (titleFromPaused) {
      return { status: 'paused', title: titleFromPaused, updatedAt: timestamp }
    }

    const titleFromDone = this.extractPatternCapture(primaryLine, /^✓ Goal done\s*\([^)]*\):\s*(.+)$/)
    if (titleFromDone) {
      return { status: 'done', title: titleFromDone, updatedAt: timestamp }
    }

    const fallbackTitle = existingGoal?.title || 'Standing goal'

    if (/^↻ Continuing toward goal\b/i.test(primaryLine)) {
      return {
        detail: primaryLine.replace(/^↻\s*/, ''),
        status: 'active',
        title: fallbackTitle,
        updatedAt: timestamp
      }
    }

    if (/^⏳ Goal parked\b/i.test(primaryLine)) {
      return {
        detail: primaryLine.replace(/^⏳\s*/, ''),
        status: 'waiting',
        title: fallbackTitle,
        updatedAt: timestamp
      }
    }

    if (/^⏸ Goal paused\b/i.test(primaryLine)) {
      return {
        detail: primaryLine.replace(/^⏸\s*/, ''),
        status: 'paused',
        title: fallbackTitle,
        updatedAt: timestamp
      }
    }

    if (/^✓ Goal achieved\b/i.test(primaryLine)) {
      return {
        detail: primaryLine.replace(/^✓\s*/, ''),
        status: 'done',
        title: fallbackTitle,
        updatedAt: timestamp
      }
    }

    return undefined
  }
}

export function setSessionGoal(sid: string, goal: SessionGoal): void {
  if (!sid) return

  sessionTimeoutCoordinator.cancel(sid)
  $goalsBySession.set({ ...$goalsBySession.get(), [sid]: goal })

  if (goal.status === 'done') {
    sessionTimeoutCoordinator.schedule(sid, GOAL_COMPLETION_RETENTION_MS, () => clearSessionGoal(sid))
  }
}

export function clearSessionGoal(sid: string): void {
  sessionTimeoutCoordinator.cancel(sid)

  const currentMap = $goalsBySession.get()
  if (!(sid in currentMap)) return

  const { [sid]: _, ...remainingGoals } = currentMap
  $goalsBySession.set(remainingGoals)
}

export function applyGoalStatusText(sid: string, text: string, opts?: { hydrate?: boolean }): void {
  if (!sid) return

  const currentGoal = $goalsBySession.get()[sid]
  const parsedNextGoal = GoalOutputParser.parseStatus(text, currentGoal)

  if (parsedNextGoal === null) {
    clearSessionGoal(sid)
  } else if (parsedNextGoal) {
    if (opts?.hydrate && parsedNextGoal.status === 'done') {
      clearSessionGoal(sid)
      return
    }

    setSessionGoal(sid, parsedNextGoal)
  }
}

export async function refreshSessionGoal(sid: string): Promise<void> {
  const activeGateway = $gateway.get()

  if (!sid || !activeGateway || isSessionGone(sid)) {
    return
  }

  try {
    const outcome = await requestForOwnedSession<{ output?: string }>(
      sid,
      ambientRequestFor(activeGateway),
      'slash.exec',
      {
        command: 'goal status',
        session_id: sid
      }
    )

    applyGoalStatusText(sid, outcome?.output ?? '', { hydrate: true })
  } catch (refreshErr) {
    if (isSessionGoneForBackgroundPolling(refreshErr)) {
      markSessionGone(sid)
    }
  }
}
