import { atom } from 'nanostores'
import { $gateway } from './gateway'
import { refreshSessionGoal } from './goals'
import { isSessionGone, isSessionGoneForBackgroundPolling, markSessionGone } from './runtime-gone'
import { ambientRequestFor } from './session-gone-latch'
import { requestForOwnedSession } from './session-states'

export type SessionControlGoalStatus = 'active' | 'done' | 'paused'
export type SessionControlLoopMode = 'interval' | 'self_paced'
export type SessionControlLoopStatus = 'active' | 'done' | 'paused'
export type SessionControlHeartbeatStatus = 'active' | 'paused'

export interface SessionControlGoalContract {
  boundaries: string
  constraints: string
  outcome: string
  stop_when: string
  verification: string
}

export interface SessionControlGate {
  attempts: number
  command: string
  last_exit_code: number | null
  max_retries: number
  timeout_seconds: number
}

export type SessionControlWaitBarrier =
  | { reason: string; type: 'until'; until_at: number }
  | { reason: string; target: string; type: 'session' }
  | { reason: string; target: number; type: 'pid' }

export interface SessionControlGoal {
  contract: SessionControlGoalContract
  gates: SessionControlGate[]
  last_reason?: string
  last_verdict?: 'blocked' | 'continue' | 'done' | 'skipped' | 'wait'
  max_turns: number
  paused_reason?: string
  status: SessionControlGoalStatus
  subgoals: string[]
  title: string
  turns_used: number
  updated_at?: number
  wait_barrier?: SessionControlWaitBarrier
  created_at?: number
}

export interface SessionControlLoop {
  awaiting_response: boolean
  created_at: number
  current_delay: number
  deferred_by_goal: boolean
  interval_seconds: number
  last_fired_at: number
  last_stop_reason?: string
  max_ticks: number
  mode: SessionControlLoopMode
  next_due_at: number
  paused_reason?: string
  prompt: string
  status: SessionControlLoopStatus
  ticks_fired: number
  times: number
  until: string
}

export interface SessionControlHeartbeat {
  created_at: number
  fire_count: number
  interval_seconds: number
  last_fired_at: number
  prompt: string
  status: SessionControlHeartbeatStatus
}

export interface SessionControlSnapshot {
  goal: SessionControlGoal | null
  heartbeat: SessionControlHeartbeat | null
  loop: SessionControlLoop | null
  revision: string
  updated_at: number
}

export type SessionControlAction =
  | 'goal.clear'
  | 'goal.pause'
  | 'goal.resume'
  | 'goal.unwait'
  | 'heartbeat.clear'
  | 'heartbeat.pause'
  | 'heartbeat.resume'
  | 'loop.pause'
  | 'loop.resume'
  | 'loop.stop'
  | 'subgoal.add'
  | 'subgoal.clear'
  | 'subgoal.remove'

export type SessionControlActionArgs = { index: number } | { text: string }

export interface SessionControlDispatch {
  display: string | null
  message: string | null
  notice: string | null
  output: string | null
  type: 'exec' | 'send'
}

export interface SessionControlEntry {
  capability: 'unknown' | 'supported' | 'unsupported'
  error: string | null
  loading: boolean
  pendingAction: SessionControlAction | null
  snapshot: SessionControlSnapshot | null
}

interface RefreshOptions {
  background?: boolean
}

type RecordObject = Record<string, unknown>

const ALLOWED_GOAL_STATUSES = new Set<SessionControlGoalStatus>(['active', 'done', 'paused'])
const ALLOWED_GOAL_VERDICTS = new Set<NonNullable<SessionControlGoal['last_verdict']>>([
  'blocked',
  'continue',
  'done',
  'skipped',
  'wait'
])
const ALLOWED_LOOP_MODES = new Set<SessionControlLoopMode>(['interval', 'self_paced'])
const ALLOWED_LOOP_STATUSES = new Set<SessionControlLoopStatus>(['active', 'done', 'paused'])
const ALLOWED_HEARTBEAT_STATUSES = new Set<SessionControlHeartbeatStatus>(['active', 'paused'])
const ALLOWED_DISPATCH_TYPES = new Set<SessionControlDispatch['type']>(['exec', 'send'])
const MAX_ERROR_CHAR_LIMIT = 240

const activeSessionVersions = new Map<string, number>()
const eventSequenceVersions = new Map<string, number>()

export const $sessionControlBySession = atom<Record<string, SessionControlEntry>>({})

function isPlainObject(val: unknown): val is RecordObject {
  return val !== null && typeof val === 'object' && !Array.isArray(val)
}

function hasPropertyKey(obj: RecordObject, prop: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, prop)
}

function matchesExactShape(obj: RecordObject, mandatoryProps: string[], optionalProps: string[] = []): boolean {
  const allowedSet = new Set([...mandatoryProps, ...optionalProps])
  return mandatoryProps.every(key => hasPropertyKey(obj, key)) && Object.keys(obj).every(k => allowedSet.has(k))
}

function isNumericInteger(val: unknown): val is number {
  return Number.isInteger(val)
}

function parseGoalContract(raw: unknown): SessionControlGoalContract | null {
  if (
    !isPlainObject(raw) ||
    !matchesExactShape(raw, ['outcome', 'verification', 'constraints', 'boundaries', 'stop_when'])
  ) {
    return null
  }

  if (
    typeof raw.outcome !== 'string' ||
    typeof raw.verification !== 'string' ||
    typeof raw.constraints !== 'string' ||
    typeof raw.boundaries !== 'string' ||
    typeof raw.stop_when !== 'string'
  ) {
    return null
  }

  return {
    boundaries: raw.boundaries,
    constraints: raw.constraints,
    outcome: raw.outcome,
    stop_when: raw.stop_when,
    verification: raw.verification
  }
}

function parseExecutionGate(raw: unknown): SessionControlGate | null {
  if (
    !isPlainObject(raw) ||
    !matchesExactShape(raw, ['command', 'timeout_seconds', 'max_retries', 'attempts', 'last_exit_code'])
  ) {
    return null
  }

  if (
    typeof raw.command !== 'string' ||
    !isNumericInteger(raw.timeout_seconds) ||
    !isNumericInteger(raw.max_retries) ||
    !isNumericInteger(raw.attempts) ||
    (raw.last_exit_code !== null && !isNumericInteger(raw.last_exit_code))
  ) {
    return null
  }

  return {
    attempts: raw.attempts,
    command: raw.command,
    last_exit_code: raw.last_exit_code,
    max_retries: raw.max_retries,
    timeout_seconds: raw.timeout_seconds
  }
}

function parseWaitBarrier(raw: unknown): SessionControlWaitBarrier | null {
  if (!isPlainObject(raw) || typeof raw.reason !== 'string' || typeof raw.type !== 'string') {
    return null
  }

  if (raw.type === 'until' && typeof raw.until_at === 'number' && Number.isFinite(raw.until_at)) {
    return { reason: raw.reason, type: 'until', until_at: raw.until_at }
  }

  if (raw.type === 'session' && typeof raw.target === 'string') {
    return { reason: raw.reason, target: raw.target, type: 'session' }
  }

  if (raw.type === 'pid' && isNumericInteger(raw.target)) {
    return { reason: raw.reason, target: raw.target, type: 'pid' }
  }

  return null
}

function parseGoalStructure(raw: unknown): SessionControlGoal | null {
  if (!isPlainObject(raw)) {
    return null
  }

  const contract = parseGoalContract(raw.contract)
  if (!contract || typeof raw.title !== 'string' || !ALLOWED_GOAL_STATUSES.has(raw.status as SessionControlGoalStatus)) {
    return null
  }

  if (!isNumericInteger(raw.max_turns) || !isNumericInteger(raw.turns_used) || !Array.isArray(raw.subgoals)) {
    return null
  }

  const subgoals: string[] = []
  for (const item of raw.subgoals) {
    if (typeof item !== 'string') {
      return null
    }
    subgoals.push(item)
  }

  const gates: SessionControlGate[] = []
  if (Array.isArray(raw.gates)) {
    for (const gateCandidate of raw.gates) {
      const parsedGate = parseExecutionGate(gateCandidate)
      if (!parsedGate) {
        return null
      }
      gates.push(parsedGate)
    }
  }

  let wait_barrier: SessionControlWaitBarrier | undefined
  if (raw.wait_barrier !== undefined && raw.wait_barrier !== null) {
    const parsedBarrier = parseWaitBarrier(raw.wait_barrier)
    if (!parsedBarrier) {
      return null
    }
    wait_barrier = parsedBarrier
  }

  const last_verdict =
    raw.last_verdict !== undefined && ALLOWED_GOAL_VERDICTS.has(raw.last_verdict as any)
      ? (raw.last_verdict as SessionControlGoal['last_verdict'])
      : undefined

  return {
    contract,
    gates,
    last_reason: typeof raw.last_reason === 'string' ? raw.last_reason : undefined,
    last_verdict,
    max_turns: raw.max_turns,
    paused_reason: typeof raw.paused_reason === 'string' ? raw.paused_reason : undefined,
    status: raw.status as SessionControlGoalStatus,
    subgoals,
    title: raw.title,
    turns_used: raw.turns_used,
    updated_at: typeof raw.updated_at === 'number' ? raw.updated_at : undefined,
    created_at: typeof raw.created_at === 'number' ? raw.created_at : undefined,
    wait_barrier
  }
}

function parseHeartbeatStructure(raw: unknown): SessionControlHeartbeat | null {
  if (!isPlainObject(raw)) {
    return null
  }

  if (
    typeof raw.prompt !== 'string' ||
    !ALLOWED_HEARTBEAT_STATUSES.has(raw.status as SessionControlHeartbeatStatus) ||
    !isNumericInteger(raw.interval_seconds) ||
    !isNumericInteger(raw.fire_count) ||
    typeof raw.created_at !== 'number' ||
    typeof raw.last_fired_at !== 'number'
  ) {
    return null
  }

  return {
    created_at: raw.created_at,
    fire_count: raw.fire_count,
    interval_seconds: raw.interval_seconds,
    last_fired_at: raw.last_fired_at,
    prompt: raw.prompt,
    status: raw.status as SessionControlHeartbeatStatus
  }
}

function parseLoopStructure(raw: unknown): SessionControlLoop | null {
  if (!isPlainObject(raw)) {
    return null
  }

  if (
    typeof raw.prompt !== 'string' ||
    typeof raw.until !== 'string' ||
    !ALLOWED_LOOP_MODES.has(raw.mode as SessionControlLoopMode) ||
    !ALLOWED_LOOP_STATUSES.has(raw.status as SessionControlLoopStatus) ||
    !isNumericInteger(raw.interval_seconds) ||
    !isNumericInteger(raw.ticks_fired) ||
    !isNumericInteger(raw.max_ticks) ||
    !isNumericInteger(raw.times) ||
    typeof raw.current_delay !== 'number' ||
    typeof raw.created_at !== 'number' ||
    typeof raw.last_fired_at !== 'number' ||
    typeof raw.next_due_at !== 'number' ||
    typeof raw.awaiting_response !== 'boolean' ||
    typeof raw.deferred_by_goal !== 'boolean'
  ) {
    return null
  }

  return {
    awaiting_response: raw.awaiting_response,
    created_at: raw.created_at,
    current_delay: raw.current_delay,
    deferred_by_goal: raw.deferred_by_goal,
    interval_seconds: raw.interval_seconds,
    last_fired_at: raw.last_fired_at,
    last_stop_reason: typeof raw.last_stop_reason === 'string' ? raw.last_stop_reason : undefined,
    max_ticks: raw.max_ticks,
    mode: raw.mode as SessionControlLoopMode,
    next_due_at: raw.next_due_at,
    paused_reason: typeof raw.paused_reason === 'string' ? raw.paused_reason : undefined,
    prompt: raw.prompt,
    status: raw.status as SessionControlLoopStatus,
    ticks_fired: raw.ticks_fired,
    times: raw.times,
    until: raw.until
  }
}

export function parseSessionControlSnapshot(value: unknown): SessionControlSnapshot | null {
  if (!isPlainObject(value) || typeof value.revision !== 'string' || typeof value.updated_at !== 'number') {
    return null
  }

  const goal = value.goal ? parseGoalStructure(value.goal) : null
  if (value.goal && !goal) {
    return null
  }

  const heartbeat = value.heartbeat ? parseHeartbeatStructure(value.heartbeat) : null
  if (value.heartbeat && !heartbeat) {
    return null
  }

  const loop = value.loop ? parseLoopStructure(value.loop) : null
  if (value.loop && !loop) {
    return null
  }

  return {
    goal,
    heartbeat,
    loop,
    revision: value.revision,
    updated_at: value.updated_at
  }
}

function parseSessionControlDispatch(value: unknown): SessionControlDispatch | null {
  if (!isPlainObject(value) || !ALLOWED_DISPATCH_TYPES.has(value.type as SessionControlDispatch['type'])) {
    return null
  }

  return {
    display: typeof value.display === 'string' ? value.display : null,
    message: typeof value.message === 'string' ? value.message : null,
    notice: typeof value.notice === 'string' ? value.notice : null,
    output: typeof value.output === 'string' ? value.output : null,
    type: value.type as SessionControlDispatch['type']
  }
}

function constructInitialEntry(): SessionControlEntry {
  return {
    capability: 'unknown',
    error: null,
    loading: false,
    pendingAction: null,
    snapshot: null
  }
}

function commitEntryToStore(sessionId: string, nextEntry: SessionControlEntry): void {
  const currentStore = $sessionControlBySession.get()
  $sessionControlBySession.set({ ...currentStore, [sessionId]: nextEntry })
}

function bumpVersionToken(sessionId: string): number {
  const nextToken = (activeSessionVersions.get(sessionId) ?? 0) + 1
  activeSessionVersions.set(sessionId, nextToken)
  return nextToken
}

function isTokenValid(sessionId: string, token: number): boolean {
  return activeSessionVersions.get(sessionId) === token
}

function getLatestEventVersion(sessionId: string): number {
  return eventSequenceVersions.get(sessionId) ?? 0
}

function applyParsedSnapshot(sessionId: string, snapshot: SessionControlSnapshot): SessionControlEntry {
  const current = $sessionControlBySession.get()[sessionId] ?? constructInitialEntry()
  const updated: SessionControlEntry = {
    ...current,
    capability: 'supported',
    error: null,
    loading: false,
    pendingAction: null,
    snapshot
  }
  commitEntryToStore(sessionId, updated)
  return updated
}

export function applySessionControlSnapshot(sessionId: string, rawSnapshot: unknown): SessionControlEntry | undefined {
  if (!sessionId) {
    return undefined
  }

  const parsed = parseSessionControlSnapshot(rawSnapshot)
  if (!parsed) {
    return undefined
  }

  bumpVersionToken(sessionId)
  return applyParsedSnapshot(sessionId, parsed)
}

export function applySessionControlUpdate(sessionId: string, rawSnapshot: unknown): SessionControlEntry | undefined {
  if (!sessionId) {
    return undefined
  }

  const existing = $sessionControlBySession.get()[sessionId]
  if (existing?.capability === 'unsupported') {
    return existing
  }

  const parsed = parseSessionControlSnapshot(rawSnapshot)
  if (!parsed) {
    return undefined
  }

  const currentEventNum = getLatestEventVersion(sessionId) + 1
  eventSequenceVersions.set(sessionId, currentEventNum)

  bumpVersionToken(sessionId)
  return applyParsedSnapshot(sessionId, parsed)
}

export function clearSessionControl(sessionId: string): void {
  bumpVersionToken(sessionId)
  eventSequenceVersions.delete(sessionId)

  const currentRecords = $sessionControlBySession.get()
  if (!(sessionId in currentRecords)) {
    return
  }

  const { [sessionId]: _dropped, ...retained } = currentRecords
  $sessionControlBySession.set(retained)
}

export function clearAllSessionControl(): void {
  for (const sid of new Set([...activeSessionVersions.keys(), ...Object.keys($sessionControlBySession.get())])) {
    bumpVersionToken(sid)
  }

  $sessionControlBySession.set({})
  activeSessionVersions.clear()
  eventSequenceVersions.clear()
}

function initiateReadSequence(sessionId: string, isBackground: boolean): number {
  const token = bumpVersionToken(sessionId)
  const current = $sessionControlBySession.get()[sessionId] ?? constructInitialEntry()

  commitEntryToStore(sessionId, {
    ...current,
    error: null,
    loading: isBackground ? current.loading : true
  })

  return token
}

function initiateActionSequence(sessionId: string, action: SessionControlAction): number {
  const token = bumpVersionToken(sessionId)
  const current = $sessionControlBySession.get()[sessionId] ?? constructInitialEntry()

  commitEntryToStore(sessionId, {
    ...current,
    error: null,
    loading: true,
    pendingAction: action
  })

  return token
}

function truncateErrorMessage(err: unknown): string {
  const rawMsg =
    err instanceof Error
      ? err.message
      : isPlainObject(err) && typeof err.message === 'string'
        ? err.message
        : 'Session control request failed'

  return rawMsg.trim().slice(0, MAX_ERROR_CHAR_LIMIT) || 'Session control request failed'
}

function recordFailure(sessionId: string, token: number, error: unknown, resetAction: boolean): void {
  if (!isTokenValid(sessionId, token)) {
    return
  }

  const current = $sessionControlBySession.get()[sessionId] ?? constructInitialEntry()
  commitEntryToStore(sessionId, {
    ...current,
    error: truncateErrorMessage(error),
    loading: false,
    pendingAction: resetAction ? null : current.pendingAction
  })
}

function completeGoneSessionRequest(sessionId: string, token: number, resetAction: boolean): void {
  if (!isTokenValid(sessionId, token)) {
    return
  }

  markSessionGone(sessionId)
  const current = $sessionControlBySession.get()[sessionId] ?? constructInitialEntry()
  commitEntryToStore(sessionId, {
    ...current,
    loading: false,
    pendingAction: resetAction ? null : current.pendingAction
  })
}

function designateUnsupportedCapability(sessionId: string, token: number): boolean {
  if (!isTokenValid(sessionId, token)) {
    return false
  }

  const current = $sessionControlBySession.get()[sessionId] ?? constructInitialEntry()
  if (current.capability === 'unsupported') {
    return false
  }

  bumpVersionToken(sessionId)
  commitEntryToStore(sessionId, {
    ...current,
    capability: 'unsupported',
    error: null,
    loading: false,
    pendingAction: null
  })

  return true
}

function detectRpcMethodNotFound(error: unknown): boolean {
  if (isPlainObject(error) && error.code === -32601) {
    return true
  }

  const errorString =
    error instanceof Error
      ? error.message
      : isPlainObject(error) && typeof error.message === 'string'
        ? error.message
        : ''

  return (
    errorString.toLowerCase().includes('method not found') ||
    errorString.toLowerCase().includes('method-not-found')
  )
}

export async function refreshSessionControl(
  sessionId: string,
  options: RefreshOptions = {}
): Promise<SessionControlEntry | undefined> {
  const existing = $sessionControlBySession.get()[sessionId]

  if (!sessionId || existing?.capability === 'unsupported' || isSessionGone(sessionId)) {
    return existing
  }

  const gateway = $gateway.get()
  if (!gateway) {
    return existing
  }

  const token = initiateReadSequence(sessionId, Boolean(options.background))

  try {
    const response = await requestForOwnedSession<unknown>(
      sessionId,
      ambientRequestFor(gateway),
      'session.control.read',
      { session_id: sessionId }
    )

    if (!isTokenValid(sessionId, token)) {
      return $sessionControlBySession.get()[sessionId]
    }

    const snapshot = isPlainObject(response) ? parseSessionControlSnapshot(response.control) : null

    if (!snapshot) {
      recordFailure(sessionId, token, new Error('Invalid session.control.read response'), false)
      return $sessionControlBySession.get()[sessionId]
    }

    return applyParsedSnapshot(sessionId, snapshot)
  } catch (error) {
    if (!isTokenValid(sessionId, token)) {
      return $sessionControlBySession.get()[sessionId]
    }

    if (detectRpcMethodNotFound(error)) {
      const changed = designateUnsupportedCapability(sessionId, token)
      if (changed) {
        await refreshSessionGoal(sessionId)
      }
      return $sessionControlBySession.get()[sessionId]
    }

    if (isSessionGoneForBackgroundPolling(error)) {
      completeGoneSessionRequest(sessionId, token, false)
      return $sessionControlBySession.get()[sessionId]
    }

    recordFailure(sessionId, token, error, false)
    return $sessionControlBySession.get()[sessionId]
  }
}

export async function runSessionControlAction(
  sessionId: string,
  action: SessionControlAction,
  args?: SessionControlActionArgs
): Promise<SessionControlDispatch> {
  if (!sessionId) {
    throw new Error('A session id is required for session control')
  }

  if (isSessionGone(sessionId)) {
    throw new Error('Session not found')
  }

  const gateway = $gateway.get()
  if (!gateway) {
    throw new Error('Session control gateway is unavailable')
  }

  const versionSnapshot = getLatestEventVersion(sessionId)
  const token = initiateActionSequence(sessionId, action)

  try {
    const response = await requestForOwnedSession<unknown>(
      sessionId,
      ambientRequestFor(gateway),
      'session.control',
      {
        action,
        args: args ?? {},
        session_id: sessionId
      }
    )

    const snapshot = isPlainObject(response) ? parseSessionControlSnapshot(response.control) : null
    const dispatch = isPlainObject(response) ? parseSessionControlDispatch(response.dispatch) : null

    if (!snapshot || !dispatch) {
      const validationErr = new Error('Invalid session.control action response')
      recordFailure(sessionId, token, validationErr, true)
      throw validationErr
    }

    if (isTokenValid(sessionId, token)) {
      applyParsedSnapshot(sessionId, snapshot)
    }

    return dispatch
  } catch (error) {
    if (detectRpcMethodNotFound(error)) {
      const changed =
        versionSnapshot === getLatestEventVersion(sessionId)
          ? designateUnsupportedCapability(sessionId, token)
          : false

      if (changed) {
        await refreshSessionGoal(sessionId)
      } else {
        recordFailure(sessionId, token, error, true)
      }
    } else if (isSessionGoneForBackgroundPolling(error)) {
      completeGoneSessionRequest(sessionId, token, true)
    } else {
      recordFailure(sessionId, token, error, true)
    }

    throw error
  }
}

export async function refreshSupportedSessionControlAfterTurn(sessionId: string): Promise<void> {
  if (!sessionId || $sessionControlBySession.get()[sessionId]?.capability !== 'supported') {
    return
  }

  await refreshSessionControl(sessionId, { background: true })
}
