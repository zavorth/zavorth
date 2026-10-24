import { atom } from 'nanostores'
import { capitalize } from '@/lib/text'

export type SubagentStatus = 'completed' | 'failed' | 'interrupted' | 'queued' | 'running'
export type SubagentStreamKind = 'progress' | 'summary' | 'thinking' | 'tool'

export interface SubagentStreamEntry {
  at: number
  isError?: boolean
  kind: SubagentStreamKind
  text: string
}

export interface SubagentProgress {
  id: string
  parentId: null | string
  goal: string
  sessionId?: string
  delegationId?: string
  model?: string
  status: SubagentStatus
  taskCount: number
  taskIndex: number
  startedAt: number
  updatedAt: number
  durationSeconds?: number
  costUsd?: number
  inputTokens?: number
  outputTokens?: number
  toolCount?: number
  filesRead: string[]
  filesWritten: string[]
  stream: SubagentStreamEntry[]
  summary?: string
  currentTool?: string
}

export interface SubagentNode extends SubagentProgress {
  children: SubagentNode[]
}

export type SubagentPayload = Record<string, unknown>

const TERMINAL_STATUSES: ReadonlySet<SubagentStatus> = new Set(['completed', 'failed', 'interrupted'])
const MAXIMUM_STREAM_ENTRIES = 24
const MAXIMUM_SNIPPET_LENGTH = 220
const MAXIMUM_TOOL_ARG_LENGTH = 96

export const $subagentsBySession = atom<Record<string, SubagentProgress[]>>({})

const retiredSubagentIdsRegistry = new WeakMap<SubagentProgress[], Set<string>>()

function updateSessionSubagentsState(
  sessionId: string,
  previousItems: SubagentProgress[],
  incomingItems: SubagentProgress[]
): void {
  const retiredSet = retiredSubagentIdsRegistry.get(previousItems) ?? new Set<string>()

  for (const item of previousItems) {
    if (TERMINAL_STATUSES.has(item.status)) {
      retiredSet.add(item.id)
    }
  }

  if (retiredSet.size > 0) {
    retiredSubagentIdsRegistry.set(incomingItems, retiredSet)
  }

  const currentRecords = $subagentsBySession.get()
  $subagentsBySession.set({ ...currentRecords, [sessionId]: incomingItems })
}

const isNonEmptyString = (val: unknown): val is string => typeof val === 'string'
const extractStringField = (val: unknown): string => (isNonEmptyString(val) ? val : '')
const extractNumericField = (val: unknown): number | undefined =>
  typeof val === 'number' && Number.isFinite(val) ? val : undefined
const extractStringArray = (val: unknown): string[] => (Array.isArray(val) ? val.filter(isNonEmptyString) : [])

const parseSubagentStatus = (statusValue: unknown, isTerminalCompleteEvent = false): SubagentStatus => {
  if (statusValue === 'completed' || statusValue === 'failed' || statusValue === 'interrupted') {
    return statusValue
  }

  if (statusValue === 'timeout' || statusValue === 'error') {
    return 'failed'
  }

  if (statusValue === 'cancelled' || statusValue === 'canceled') {
    return 'interrupted'
  }

  if (isTerminalCompleteEvent) {
    return 'failed'
  }

  return statusValue === 'queued' ? statusValue : 'running'
}

const truncateSnippet = (rawText: string, maxLength = MAXIMUM_SNIPPET_LENGTH): string => {
  const normalized = rawText.replace(/\s+/g, ' ').trim()
  if (!normalized) {
    return ''
  }
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 1)}…` : normalized
}

const formatToolIdentifier = (name: string): string =>
  name.split('_').filter(Boolean).map(capitalize).join(' ') || name

const formatToolCallPreview = (name: string, argumentPreview = ''): string => {
  const brief = truncateSnippet(argumentPreview, MAXIMUM_TOOL_ARG_LENGTH)
  return brief ? `${formatToolIdentifier(name)}("${brief}")` : formatToolIdentifier(name)
}

interface TailRecord {
  isError?: boolean
  preview?: string
  tool?: string
}

const parseTailRecords = (val: unknown): TailRecord[] =>
  Array.isArray(val)
    ? val
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map(entry => ({
          isError: entry.is_error === true,
          preview: extractStringField(entry.preview) || undefined,
          tool: extractStringField(entry.tool) || undefined
        }))
    : []

const deriveSubagentIdentifier = (payload: SubagentPayload): string =>
  extractStringField(payload.subagent_id) ||
  `${extractStringField(payload.parent_id) || 'root'}:${extractNumericField(payload.task_index) ?? 0}:${extractStringField(payload.goal)}`

const appendStreamEntry = (
  collection: SubagentStreamEntry[],
  newEntry: SubagentStreamEntry
): SubagentStreamEntry[] => {
  const tail = collection.at(-1)

  if (tail?.kind === newEntry.kind && tail.text === newEntry.text && tail.isError === newEntry.isError) {
    return collection
  }

  return [...collection, newEntry].slice(-MAXIMUM_STREAM_ENTRIES)
}

const generateTimeoutSummary = (payload: SubagentPayload): string => {
  const duration = extractNumericField(payload.duration_seconds)
  return extractStringField(payload.status) === 'timeout'
    ? `Timed out after ${duration ?? '?'}s`
    : ''
}

function constructStreamEntries(
  payload: SubagentPayload,
  status: SubagentStatus,
  eventType: string,
  timestamp: number
): SubagentStreamEntry[] {
  const resultEntries: SubagentStreamEntry[] = []
  const toolName = extractStringField(payload.tool_name)
  const toolPreview = extractStringField(payload.tool_preview) || extractStringField(payload.text)
  const displayText = truncateSnippet(extractStringField(payload.text) || toolPreview)

  for (const tail of parseTailRecords(payload.output_tail)) {
    const formattedLine = tail.tool
      ? formatToolCallPreview(tail.tool, tail.preview ?? '')
      : truncateSnippet(tail.preview ?? '')

    if (formattedLine) {
      resultEntries.push({
        at: timestamp,
        isError: tail.isError,
        kind: tail.tool ? 'tool' : 'progress',
        text: formattedLine
      })
    }
  }

  if (toolName) {
    resultEntries.push({
      at: timestamp,
      isError: Boolean(payload.error),
      kind: 'tool',
      text: formatToolCallPreview(toolName, toolPreview)
    })
  }

  if (eventType === 'subagent.progress' && displayText) {
    resultEntries.push({
      at: timestamp,
      isError: Boolean(payload.error),
      kind: 'progress',
      text: displayText
    })
  }

  if (eventType === 'subagent.thinking' && displayText) {
    resultEntries.push({ at: timestamp, kind: 'thinking', text: displayText })
  }

  const finalizedSummary = truncateSnippet(
    extractStringField(payload.summary) ||
      extractStringField(payload.text) ||
      generateTimeoutSummary(payload)
  )

  if (TERMINAL_STATUSES.has(status) && finalizedSummary) {
    resultEntries.push({
      at: timestamp,
      isError: status === 'failed',
      kind: 'summary',
      text: finalizedSummary
    })
  }

  return resultEntries
}

function convertPayloadToProgress(
  payload: SubagentPayload,
  previous?: SubagentProgress,
  eventType = ''
): SubagentProgress {
  const currentMoment = Date.now()
  const status = parseSubagentStatus(payload.status, eventType === 'subagent.complete')
  const toolName = extractStringField(payload.tool_name)
  const stream = constructStreamEntries(payload, status, eventType, currentMoment).reduce(
    appendStreamEntry,
    previous?.stream ?? []
  )
  const filesRead = extractStringArray(payload.files_read)
  const filesWritten = extractStringArray(payload.files_written)

  return {
    costUsd: extractNumericField(payload.cost_usd) ?? previous?.costUsd,
    currentTool: TERMINAL_STATUSES.has(status) ? undefined : toolName || previous?.currentTool,
    delegationId: extractStringField(payload.delegation_id) || previous?.delegationId,
    durationSeconds: extractNumericField(payload.duration_seconds) ?? previous?.durationSeconds,
    filesRead: filesRead.length > 0 ? filesRead : (previous?.filesRead ?? []),
    filesWritten: filesWritten.length > 0 ? filesWritten : (previous?.filesWritten ?? []),
    goal: extractStringField(payload.goal) || previous?.goal || 'Subagent',
    id: previous?.id ?? deriveSubagentIdentifier(payload),
    inputTokens: extractNumericField(payload.input_tokens) ?? previous?.inputTokens,
    model: extractStringField(payload.model) || previous?.model,
    outputTokens: extractNumericField(payload.output_tokens) ?? previous?.outputTokens,
    parentId: extractStringField(payload.parent_id) || previous?.parentId || null,
    sessionId: extractStringField(payload.child_session_id) || previous?.sessionId,
    startedAt: previous?.startedAt ?? currentMoment,
    status,
    stream,
    summary:
      extractStringField(payload.summary) ||
      generateTimeoutSummary(payload) ||
      previous?.summary ||
      undefined,
    taskCount: extractNumericField(payload.task_count) ?? previous?.taskCount ?? 1,
    taskIndex: extractNumericField(payload.task_index) ?? previous?.taskIndex ?? 0,
    toolCount: extractNumericField(payload.tool_count) ?? previous?.toolCount,
    updatedAt: currentMoment
  }
}

export function reconcileSubagentSnapshot(sessionId: string, childPayloads: SubagentPayload[]): void {
  const currentRegistry = $subagentsBySession.get()
  const previousCollection = currentRegistry[sessionId] ?? []
  const incomingIds = new Set(childPayloads.map(p => extractStringField(p.subagent_id)).filter(Boolean))
  const reconciledList = previousCollection.filter(
    item => TERMINAL_STATUSES.has(item.status) || incomingIds.has(item.id)
  )

  for (const payload of childPayloads) {
    const candidateId = extractStringField(payload.subagent_id)

    if (!candidateId || retiredSubagentIdsRegistry.get(previousCollection)?.has(candidateId)) {
      continue
    }

    const targetIdx = reconciledList.findIndex(item => item.id === candidateId)
    const existingProgress = reconciledList[targetIdx]

    if (existingProgress && TERMINAL_STATUSES.has(existingProgress.status)) {
      continue
    }

    const projectedItem = convertPayloadToProgress(payload, existingProgress)
    projectedItem.startedAt =
      (extractNumericField(payload.started_at) ?? 0) * 1000 ||
      existingProgress?.startedAt ||
      projectedItem.startedAt
    projectedItem.updatedAt = existingProgress?.updatedAt ?? projectedItem.startedAt

    if (!projectedItem.stream.length && extractStringField(payload.last_tool)) {
      projectedItem.stream = [
        {
          at: projectedItem.updatedAt,
          kind: 'tool',
          text: formatToolCallPreview(extractStringField(payload.last_tool))
        }
      ]
    }

    if (targetIdx < 0) {
      reconciledList.push(projectedItem)
    } else {
      reconciledList[targetIdx] =
        JSON.stringify(existingProgress) === JSON.stringify(projectedItem)
          ? existingProgress
          : projectedItem
    }
  }

  if (
    reconciledList.length !== previousCollection.length ||
    reconciledList.some((item, index) => item !== previousCollection[index])
  ) {
    updateSessionSubagentsState(sessionId, previousCollection, reconciledList)
  }
}

export function clearSessionSubagents(sessionId: string): void {
  const currentMap = $subagentsBySession.get()

  if (!(sessionId in currentMap)) {
    return
  }

  const { [sessionId]: _dropped, ...rest } = currentMap
  $subagentsBySession.set(rest)
}

export function pruneFinishedSessionSubagents(sessionId: string): void {
  const currentMap = $subagentsBySession.get()
  const sessionList = currentMap[sessionId]

  if (!sessionList?.length) {
    return
  }

  const uncompletedItems = sessionList.filter(
    item => item.status === 'running' || item.status === 'queued'
  )

  if (uncompletedItems.length === sessionList.length) {
    return
  }

  updateSessionSubagentsState(sessionId, sessionList, uncompletedItems)
}

export function pruneDelegateFallbackSubagents(sessionId: string): void {
  const currentMap = $subagentsBySession.get()
  const sessionList = currentMap[sessionId]

  if (!sessionList?.length) {
    return
  }

  const nonDelegates = sessionList.filter(item => !item.id.startsWith('delegate-tool:'))

  if (nonDelegates.length === sessionList.length) {
    return
  }

  updateSessionSubagentsState(sessionId, sessionList, nonDelegates)
}

export function upsertSubagent(
  sessionId: string,
  payload: SubagentPayload,
  createIfMissing = true,
  eventType?: string
): void {
  const currentMap = $subagentsBySession.get()
  const sessionList = currentMap[sessionId] ?? []
  const subagentId = deriveSubagentIdentifier(payload)
  const itemIndex = sessionList.findIndex(item => item.id === subagentId)

  if (
    retiredSubagentIdsRegistry.get(sessionList)?.has(subagentId) ||
    (itemIndex < 0 && !createIfMissing)
  ) {
    return
  }

  const existingItem = itemIndex >= 0 ? sessionList[itemIndex] : undefined

  if (existingItem && TERMINAL_STATUSES.has(existingItem.status)) {
    return
  }

  const transformedItem = convertPayloadToProgress(payload, existingItem, eventType)
  const nextCollection =
    itemIndex >= 0
      ? sessionList.map(item => (item.id === subagentId ? transformedItem : item))
      : [...sessionList, transformedItem]

  updateSessionSubagentsState(sessionId, sessionList, nextCollection)
}

export function buildSubagentTree(itemsList: readonly SubagentProgress[]): SubagentNode[] {
  const nodeLookup = new Map<string, SubagentNode>()

  for (const item of itemsList) {
    nodeLookup.set(item.id, { ...item, children: [] })
  }

  const rootNodes: SubagentNode[] = []

  for (const node of nodeLookup.values()) {
    const parentNode = node.parentId ? nodeLookup.get(node.parentId) : null

    if (parentNode) {
      parentNode.children.push(node)
    } else {
      rootNodes.push(node)
    }
  }

  const orderingComparator = (first: SubagentNode, second: SubagentNode): number =>
    first.startedAt - second.startedAt ||
    first.taskIndex - second.taskIndex ||
    first.goal.localeCompare(second.goal)

  const traverseAndSort = (node: SubagentNode): void => {
    node.children.sort(orderingComparator).forEach(traverseAndSort)
  }

  rootNodes.sort(orderingComparator).forEach(traverseAndSort)

  return rootNodes
}

export const activeSubagentCount = (itemsList: readonly SubagentProgress[]): number =>
  itemsList.filter(item => item.status === 'queued' || item.status === 'running').length

export const failedSubagentCount = (itemsList: readonly SubagentProgress[]): number =>
  itemsList.filter(item => item.status === 'failed' || item.status === 'interrupted').length

export const allSubagents = (sessionProgressMap: Record<string, SubagentProgress[]>): SubagentProgress[] =>
  Object.values(sessionProgressMap).flat()
