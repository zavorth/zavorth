import { atom, computed } from 'nanostores'
import { translateNow } from '@/i18n'
import { stableArray } from '@/lib/stable-array'
import { type TodoItem, type TodoStatus, todoTree } from '@/lib/todos'
import { $gateway } from './gateway'
import { $goalsBySession, type GoalStatus } from './goals'
import { dispatchNativeNotification } from './native-notifications'
import { notifyError } from './notifications'
import {
  isSessionGone,
  isSessionGoneForBackgroundPolling,
  markSessionGone,
  noteRuntimeAlive
} from './runtime-gone'
import { $sessions, lineageAliases } from './session'
import { ambientRequestFor } from './session-gone-latch'
import { $sessionStates, requestForOwnedSession } from './session-states'
import { $subagentsBySession, type SubagentProgress } from './subagents'
import { $todosBySession } from './todos'

export {
  isSessionGone,
  isSessionGoneForBackgroundPolling,
  markSessionGone,
  resetBackgroundPollingGuard
} from './runtime-gone'

export type StatusItemState = 'done' | 'failed' | 'running'
export type StatusItemType = 'background' | 'goal' | 'subagent' | 'todo'

export interface ComposerStatusItem {
  exitCode?: number
  currentTool?: string
  depth?: number
  goalStatus?: GoalStatus
  id: string
  output?: string
  sessionId?: string
  state: StatusItemState
  title: string
  todoStatus?: TodoStatus
  type: StatusItemType
}

export const $backgroundStatusBySession = atom<Record<string, ComposerStatusItem[]>>({})

let trackedBackgroundRunningIds: readonly string[] = []

export const $backgroundRunningSessionIds = computed(
  [$backgroundStatusBySession, $sessionStates, $sessions],
  (backgroundMap, sessionStatesMap, activeSessions) => {
    const runningSessionSet = new Set<string>()

    for (const [runtimeId, processItems] of Object.entries(backgroundMap)) {
      if (!processItems.some(item => item.state === 'running')) {
        continue
      }

      const canonicalId = sessionStatesMap[runtimeId]?.storedSessionId ?? runtimeId
      for (const alias of lineageAliases(canonicalId, activeSessions)) {
        runningSessionSet.add(alias)
      }
    }

    return (trackedBackgroundRunningIds = stableArray(trackedBackgroundRunningIds, [...runningSessionSet]))
  }
)

const userDismissedProcessIdsBySession = new Map<string, Set<string>>()

const TASK_SUCCESS_LINGER_MS = 4_000
const TASK_FAILURE_LINGER_MS = 12_000
const autoPurgeTimersBySession = new Map<string, Map<string, ReturnType<typeof setTimeout>>>()

function scheduleAutomaticDismissal(sessionId: string, itemId: string, delayMs: number): void {
  let sessionTimers = autoPurgeTimersBySession.get(sessionId)

  if (sessionTimers?.has(itemId)) {
    return
  }

  if (!sessionTimers) {
    sessionTimers = new Map()
    autoPurgeTimersBySession.set(sessionId, sessionTimers)
  }

  sessionTimers.set(
    itemId,
    setTimeout(() => {
      autoPurgeTimersBySession.get(sessionId)?.delete(itemId)
      dismissBackgroundProcess(sessionId, itemId)
    }, delayMs)
  )
}

function cancelAutomaticDismissal(sessionId: string, itemId: string): void {
  const sessionTimers = autoPurgeTimersBySession.get(sessionId)
  if (!sessionTimers) {
    return
  }

  const timerHandle = sessionTimers.get(itemId)
  if (timerHandle !== undefined) {
    clearTimeout(timerHandle)
    sessionTimers.delete(itemId)
  }
}

function purgeAllSessionDismissalTimers(sessionId: string): void {
  const sessionTimers = autoPurgeTimersBySession.get(sessionId)
  if (!sessionTimers) {
    return
  }

  for (const timer of sessionTimers.values()) {
    clearTimeout(timer)
  }

  autoPurgeTimersBySession.delete(sessionId)
}

const mapSubagentToStatusItem = (agent: SubagentProgress): ComposerStatusItem => ({
  currentTool: agent.currentTool,
  id: agent.id,
  sessionId: agent.sessionId,
  state: 'running',
  title: agent.goal,
  type: 'subagent'
})

const mapTodoToStatusItem = (task: TodoItem, treeDepth: number): ComposerStatusItem => ({
  depth: treeDepth,
  id: `todo:${task.id}`,
  state: task.status === 'in_progress' ? 'running' : 'done',
  title: task.content,
  todoStatus: task.status,
  type: 'todo'
})

const mapGoalToStatusItem = (standingGoal: { detail?: string; status: GoalStatus; title: string }): ComposerStatusItem => ({
  currentTool: standingGoal.detail,
  goalStatus: standingGoal.status,
  id: 'goal:standing',
  state: standingGoal.status === 'active' || standingGoal.status === 'waiting' ? 'running' : 'done',
  title: standingGoal.title,
  type: 'goal'
})

const areStatusItemsIdentical = (first: ComposerStatusItem, second: ComposerStatusItem): boolean =>
  first.id === second.id &&
  first.type === second.type &&
  first.state === second.state &&
  first.title === second.title &&
  first.output === second.output &&
  first.exitCode === second.exitCode &&
  first.currentTool === second.currentTool &&
  first.goalStatus === second.goalStatus &&
  first.todoStatus === second.todoStatus &&
  first.depth === second.depth &&
  first.sessionId === second.sessionId

const preserveItemReferenceIdentity = (
  previousItems: ComposerStatusItem[] | undefined,
  incomingItems: ComposerStatusItem[]
): ComposerStatusItem[] => {
  if (!previousItems) {
    return incomingItems
  }

  const stabilizedCollection = incomingItems.map((item, idx) =>
    previousItems[idx] && areStatusItemsIdentical(previousItems[idx], item)
      ? previousItems[idx]
      : item
  )

  const isStructureIdentical =
    stabilizedCollection.length === previousItems.length &&
    stabilizedCollection.every((item, idx) => item === previousItems[idx])

  return isStructureIdentical ? previousItems : stabilizedCollection
}

let cachedStatusAggregation: Record<string, ComposerStatusItem[]> = {}

export const $statusItemsBySession = computed(
  [$goalsBySession, $subagentsBySession, $backgroundStatusBySession, $todosBySession],
  (goalsStore, subagentsStore, backgroundStore, todosStore) => {
    const aggregatedResults: Record<string, ComposerStatusItem[]> = {}

    const appendItems = (sid: string, newItems: ComposerStatusItem[]) => {
      if (newItems.length > 0) {
        aggregatedResults[sid] = aggregatedResults[sid]
          ? [...aggregatedResults[sid], ...newItems]
          : newItems
      }
    }

    for (const [sid, tasksList] of Object.entries(todosStore)) {
      appendItems(
        sid,
        todoTree(tasksList).map(([item, depth]) => mapTodoToStatusItem(item, depth))
      )
    }

    for (const [sid, goalRecord] of Object.entries(goalsStore)) {
      appendItems(sid, [mapGoalToStatusItem(goalRecord)])
    }

    for (const [sid, subagentsList] of Object.entries(subagentsStore)) {
      appendItems(
        sid,
        subagentsList
          .filter(agent => agent.status === 'running' || agent.status === 'queued')
          .map(mapSubagentToStatusItem)
      )
    }

    for (const [sid, bgItems] of Object.entries(backgroundStore)) {
      appendItems(sid, bgItems)
    }

    let isGloballyUnchanged = Object.keys(cachedStatusAggregation).length === Object.keys(aggregatedResults).length

    for (const sid of Object.keys(aggregatedResults)) {
      aggregatedResults[sid] = preserveItemReferenceIdentity(cachedStatusAggregation[sid], aggregatedResults[sid]!)
      isGloballyUnchanged &&= aggregatedResults[sid] === cachedStatusAggregation[sid]
    }

    return (cachedStatusAggregation = isGloballyUnchanged ? cachedStatusAggregation : aggregatedResults)
  }
)

const CATEGORY_PRECEDENCE_ORDER: readonly StatusItemType[] = ['goal', 'todo', 'subagent', 'background']

export interface StatusGroup {
  items: ComposerStatusItem[]
  type: StatusItemType
}

export function groupStatusItems(rawItems: readonly ComposerStatusItem[]): StatusGroup[] {
  const groupedByType = new Map<StatusItemType, ComposerStatusItem[]>()

  for (const item of rawItems) {
    const bucket = groupedByType.get(item.type)
    if (bucket) {
      bucket.push(item)
    } else {
      groupedByType.set(item.type, [item])
    }
  }

  return CATEGORY_PRECEDENCE_ORDER
    .filter(type => groupedByType.has(type))
    .map(type => ({ items: groupedByType.get(type)!, type }))
}

const persistBackgroundProcesses = (sessionId: string, itemsList: ComposerStatusItem[]): void => {
  const activeRecord = $backgroundStatusBySession.get()
  const updatedRecord = { ...activeRecord }

  if (itemsList.length > 0) {
    updatedRecord[sessionId] = itemsList
  } else {
    delete updatedRecord[sessionId]
  }

  $backgroundStatusBySession.set(updatedRecord)
}

interface GatewayProcessEntry {
  command?: string
  exit_code?: number
  output_tail?: string
  session_id?: string
  status?: string
}

const transformProcessEntry = (proc: GatewayProcessEntry): ComposerStatusItem => {
  const isTerminated = proc.status === 'exited'
  const finalCode = typeof proc.exit_code === 'number' ? proc.exit_code : undefined

  return {
    exitCode: finalCode,
    id: proc.session_id ?? '',
    output: proc.output_tail || undefined,
    state: isTerminated ? (finalCode ? 'failed' : 'done') : 'running',
    title: (proc.command ?? '').split('\n')[0]!.trim() || 'background process',
    type: 'background'
  }
}

const hasBackgroundItemContentShifted = (a: ComposerStatusItem, b: ComposerStatusItem): boolean =>
  a.state === b.state && a.title === b.title && a.output === b.output && a.exitCode === b.exitCode

export function reconcileBackgroundProcesses(sessionId: string, processEntries: GatewayProcessEntry[]): void {
  const dismissedSet = userDismissedProcessIdsBySession.get(sessionId)

  const freshMap = new Map(
    processEntries
      .filter(proc => proc.session_id && !dismissedSet?.has(proc.session_id))
      .map(proc => [proc.session_id!, transformProcessEntry(proc)])
  )

  const priorCollection = $backgroundStatusBySession.get()[sessionId] ?? []
  const priorStateMap = new Map(priorCollection.map(item => [item.id, item.state]))

  for (const [id, item] of freshMap) {
    if (item.state !== 'running' && priorStateMap.get(id) === 'running') {
      dispatchNativeNotification({
        body: item.title,
        kind: 'backgroundDone',
        sessionId,
        title: translateNow(
          item.state === 'failed'
            ? 'notifications.native.backgroundFailedTitle'
            : 'notifications.native.backgroundDoneTitle'
        )
      })
    }
  }

  const reconciledExisting = priorCollection.flatMap(oldItem => {
    const matchedNew = freshMap.get(oldItem.id)
    freshMap.delete(oldItem.id)
    return matchedNew ? [hasBackgroundItemContentShifted(oldItem, matchedNew) ? oldItem : matchedNew] : []
  })

  const mergedItems = [...reconciledExisting, ...freshMap.values()]

  if (dismissedSet) {
    const liveIds = new Set(processEntries.map(proc => proc.session_id))
    for (const dismissedId of dismissedSet) {
      if (!liveIds.has(dismissedId)) {
        dismissedSet.delete(dismissedId)
      }
    }
  }

  const finishedRetentionIntervals = new Map(
    mergedItems
      .filter(item => item.state !== 'running')
      .map(item => [item.id, item.state === 'failed' ? TASK_FAILURE_LINGER_MS : TASK_SUCCESS_LINGER_MS])
  )

  for (const [id, delay] of finishedRetentionIntervals) {
    scheduleAutomaticDismissal(sessionId, id, delay)
  }

  for (const registeredId of [...(autoPurgeTimersBySession.get(sessionId)?.keys() ?? [])]) {
    if (!finishedRetentionIntervals.has(registeredId)) {
      cancelAutomaticDismissal(sessionId, registeredId)
    }
  }

  if (
    mergedItems.length === priorCollection.length &&
    mergedItems.every((item, idx) => item === priorCollection[idx])
  ) {
    return
  }

  persistBackgroundProcesses(sessionId, mergedItems)
}

export async function refreshBackgroundProcesses(sessionId: string): Promise<void> {
  const connection = $gateway.get()

  if (!sessionId || !connection || isSessionGone(sessionId)) {
    return
  }

  try {
    const outcome = await requestForOwnedSession<{ processes?: GatewayProcessEntry[] }>(
      sessionId,
      ambientRequestFor(connection),
      'process.list',
      { session_id: sessionId }
    )

    reconcileBackgroundProcesses(sessionId, outcome?.processes ?? [])
    noteRuntimeAlive(sessionId)
  } catch (error) {
    if (isSessionGoneForBackgroundPolling(error)) {
      markSessionGone(sessionId)
    }
  }
}

export function dismissBackgroundProcess(sessionId: string, processId: string): void {
  cancelAutomaticDismissal(sessionId, processId)

  const dismissedSet = userDismissedProcessIdsBySession.get(sessionId) ?? new Set<string>()
  dismissedSet.add(processId)
  userDismissedProcessIdsBySession.set(sessionId, dismissedSet)

  const activeItems = $backgroundStatusBySession.get()[sessionId] ?? []
  persistBackgroundProcesses(sessionId, activeItems.filter(item => item.id !== processId))
}

export async function stopBackgroundProcess(sessionId: string, processId: string): Promise<void> {
  const connection = $gateway.get()

  if (isSessionGone(sessionId)) {
    dismissBackgroundProcess(sessionId, processId)
    return
  }

  if (!connection) {
    notifyError(new Error('Gateway is not connected'), 'Could not stop the process')
    return
  }

  try {
    await requestForOwnedSession(sessionId, ambientRequestFor(connection), 'process.kill', {
      process_id: processId,
      session_id: sessionId
    })
    dismissBackgroundProcess(sessionId, processId)
  } catch (rejection) {
    if (isSessionGoneForBackgroundPolling(rejection)) {
      dismissBackgroundProcess(sessionId, processId)
      markSessionGone(sessionId)
      return
    }

    notifyError(rejection, 'Could not stop the process')
  }
}

export function resetSessionBackground(sessionId: string): void {
  if (!sessionId) {
    return
  }

  purgeAllSessionDismissalTimers(sessionId)

  const connection = $gateway.get()
  const activeItems = $backgroundStatusBySession.get()[sessionId] ?? []
  const dismissedSet = userDismissedProcessIdsBySession.get(sessionId) ?? new Set<string>()

  for (const item of activeItems) {
    dismissedSet.add(item.id)

    if (item.state === 'running' && connection && !isSessionGone(sessionId)) {
      void requestForOwnedSession(sessionId, ambientRequestFor(connection), 'process.kill', {
        process_id: item.id,
        session_id: sessionId
      }).catch(err => {
        if (isSessionGoneForBackgroundPolling(err)) {
          markSessionGone(sessionId)
        }
      })
    }
  }

  userDismissedProcessIdsBySession.set(sessionId, dismissedSet)
  persistBackgroundProcesses(sessionId, [])
}
