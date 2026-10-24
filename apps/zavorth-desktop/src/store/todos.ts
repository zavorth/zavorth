import { atom, computed } from 'nanostores'
import { keyedTimeouts } from '@/lib/keyed-timeouts'
import { stableRecord } from '@/lib/stable-array'
import { parseTodoRevision, parseTodos, type TodoItem } from '@/lib/todos'
import { $sessions, lineageAliases } from './session'
import { $sessionStates } from './session-states'

export const $todosBySession = atom<Record<string, TodoItem[]>>({})
export const $todoRevisionsBySession = atom<Record<string, number>>({})

export const todoListActive = (items: readonly TodoItem[]): boolean =>
  items.some(task => task.status === 'pending' || task.status === 'in_progress')

let cachedProgressMap: Readonly<Record<string, string>> = {}

export const $todoProgressBySession = computed(
  [$todosBySession, $sessionStates, $sessions],
  (tasksBySession, statesRecord, sessionsList) => {
    const nextProgressRecords: Record<string, string> = {}

    for (const [runtimeId, tasks] of Object.entries(tasksBySession)) {
      const activeOrFinished = tasks.filter(task => task.status !== 'cancelled')

      if (activeOrFinished.length === 0) {
        continue
      }

      const completedCount = activeOrFinished.filter(task => task.status === 'completed').length
      const progressLabel = `${completedCount}/${activeOrFinished.length}`
      const primarySessionId = statesRecord[runtimeId]?.storedSessionId ?? runtimeId

      for (const aliasKey of lineageAliases(primarySessionId, sessionsList)) {
        nextProgressRecords[aliasKey] = progressLabel
      }
    }

    return (cachedProgressMap = stableRecord(cachedProgressMap, nextProgressRecords))
  }
)

export function todosForHydration(tasks: readonly TodoItem[] | null): TodoItem[] | null {
  return tasks && !todoListActive(tasks) ? [...tasks] : null
}

const TERMINAL_TODO_RETENTION_MS = 4_000
const todoDisposalTimers = keyedTimeouts()

function acceptIncomingRevision(sessionId: string, candidateRevision?: null | number): boolean {
  const revisionsMap = $todoRevisionsBySession.get()
  const recordedWatermark = revisionsMap[sessionId]

  if (candidateRevision == null) {
    return true
  }

  if (recordedWatermark != null && candidateRevision < recordedWatermark) {
    return false
  }

  if (recordedWatermark !== candidateRevision) {
    $todoRevisionsBySession.set({ ...revisionsMap, [sessionId]: candidateRevision })
  }

  return true
}

export function setSessionTodos(sessionId: string, tasks: TodoItem[], revisionWatermark?: null | number): void {
  if (!sessionId) {
    return
  }

  if (!acceptIncomingRevision(sessionId, revisionWatermark)) {
    return
  }

  todoDisposalTimers.cancel(sessionId)
  $todosBySession.set({ ...$todosBySession.get(), [sessionId]: tasks })

  if (!todoListActive(tasks)) {
    todoDisposalTimers.schedule(sessionId, TERMINAL_TODO_RETENTION_MS, () => {
      removeSessionTodos(sessionId, false)
    })
  }
}

function removeSessionTodos(sessionId: string, purgeRevisionRecord: boolean): void {
  todoDisposalTimers.cancel(sessionId)

  const activeTodos = $todosBySession.get()
  if (sessionId in activeTodos) {
    const { [sessionId]: _removed, ...retainedTasks } = activeTodos
    $todosBySession.set(retainedTasks)
  }

  if (purgeRevisionRecord) {
    const activeRevisions = $todoRevisionsBySession.get()
    if (sessionId in activeRevisions) {
      const { [sessionId]: _removedRev, ...retainedRevisions } = activeRevisions
      $todoRevisionsBySession.set(retainedRevisions)
    }
  }
}

export function clearSessionTodos(sessionId: string): void {
  removeSessionTodos(sessionId, true)
}

export function clearActiveSessionTodos(sessionId: string): void {
  const existingTasks = $todosBySession.get()[sessionId]
  if (!existingTasks || !todoListActive(existingTasks)) {
    return
  }

  removeSessionTodos(sessionId, false)
}

export function restoreSessionTodosFromSnapshot(sessionId: string, snapshotPayload: unknown, isTurnActive: boolean): void {
  const parsedItems = parseTodos(snapshotPayload)

  if (!sessionId || parsedItems === null) {
    return
  }

  const watermark = parseTodoRevision(snapshotPayload)

  if (parsedItems.length === 0 && (watermark == null || watermark === 0)) {
    return
  }

  const eligibleList = isTurnActive ? parsedItems : todosForHydration(parsedItems)

  if (eligibleList !== null) {
    setSessionTodos(sessionId, eligibleList, watermark)
  } else if (acceptIncomingRevision(sessionId, watermark)) {
    removeSessionTodos(sessionId, false)
  }
}
