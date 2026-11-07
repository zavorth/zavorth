import type { ProfileScope } from './client'
import { capabilityScoped } from './client'

export type PersonasIsolationMode = 'direct' | 'temp-worktree' | 'docker' | 'wsl' | 'desktop' | 'microvm' | 'wasm' | 'external-sandbox'

export interface PersonasForgeProposal {
  id: string
  displayName: string
  vocation: string
  summary?: string | null
  systemPrompt: string
  modelPreference?: string | null
  allowedTools?: readonly string[] | null
  allowedDomains?: readonly string[] | null
  isolationMode: PersonasIsolationMode
  posture?: Readonly<Record<string, number>>
}

export interface PersonasFace {
  seed: string
  archetype: string
  palette: string
  locked: boolean
}

export interface PersonasPresentation {
  collectionId: string | null
  collectionName: string | null
  shelved: boolean
  pinned: boolean
}

export interface PersonasPersona {
  id: string
  displayName: string
  vocation: string
  summary: string | null
  systemPrompt: string
  modelPreference: string | null
  allowedTools: readonly string[] | null
  allowedDomains: readonly string[] | null
  isolationMode: PersonasIsolationMode
  posture: Readonly<Record<string, number>>
  face: PersonasFace
  home: { personaId: string; conversationId: string } | null
  habits: readonly PersonasHabit[]
  presentation: PersonasPresentation
  createdAt: string
  updatedAt: string
}

export interface PersonasRosterEntry {
  personaId: string
  displayName: string
  vocation: string
  face: PersonasFace
  lastActiveAt: string
  shelved: boolean
  pinned: boolean
  collectionId: string | null
  collectionName: string | null
  needsAttention: boolean
}

export interface PersonasHabit {
  id: string
  displayName: string
  schedule: string
  prompt: string
  enabled: boolean
}

export interface PersonasCircle {
  id: string
  displayName: string
  seatPersonaIds: readonly string[]
  paused: boolean
  turns: readonly { authorPersonaId: string; body: string }[]
}

export interface PersonasDeliberateResult {
  circle: PersonasCircle
  receipts: readonly { personaId: string; body: string; round: number; isPass: boolean }[]
  rounds: number
  settled: boolean
  needsHuman: boolean
}

export interface PersonasBringIntoBeingInput {
  id: string
  displayName: string
  vocation: string
  summary?: string | null
  systemPrompt: string
  modelPreference?: string | null
  allowedTools?: readonly string[] | null
  allowedDomains?: readonly string[] | null
  isolationMode: PersonasIsolationMode
}

export type PersonasRevisePatch = Partial<Pick<PersonasPersona, 'displayName' | 'vocation' | 'summary' | 'systemPrompt' | 'modelPreference' | 'allowedTools' | 'allowedDomains' | 'isolationMode' | 'posture' | 'face' | 'home' | 'habits' | 'presentation'>>

async function personasRpc<T>(scope: ProfileScope, method: string, params: Record<string, unknown> = {}): Promise<T> {
  const { connectionId = null, profile = 'default' } = capabilityScoped(scope)
  const { requestGatewayForAgent } = await import('@/store/gateway')

  return requestGatewayForAgent<T>(connectionId, profile, method, params, 60_000)
}

function unwrap<T extends { success: boolean }>(result: T): T {
  if (!result.success) {
    const message = (result as { error?: unknown }).error

    throw new Error(typeof message === 'string' ? message : 'Personas request failed.')
  }

  return result
}

export async function listPersonas(scope?: ProfileScope): Promise<PersonasPersona[]> {
  const result = unwrap(await personasRpc<{ success: boolean; personas?: PersonasPersona[] }>(scope, 'personas.list'))

  return result.personas ?? []
}

export async function describePersona(personaId: string, scope?: ProfileScope): Promise<PersonasPersona> {
  const result = unwrap(await personasRpc<{ success: boolean; persona?: PersonasPersona }>(scope, 'personas.describe', { personaId }))

  if (!result.persona) {
    throw new Error(`Persona not found: ${personaId}`)
  }

  return result.persona
}

export async function bringPersonaIntoBeing(input: PersonasBringIntoBeingInput, scope?: ProfileScope): Promise<PersonasPersona> {
  const result = unwrap(await personasRpc<{ success: boolean; persona?: PersonasPersona }>(scope, 'personas.bringIntoBeing', { persona: input }))

  if (!result.persona) {
    throw new Error('Persona was not created.')
  }

  return result.persona
}

export async function revisePersona(personaId: string, patch: PersonasRevisePatch, scope?: ProfileScope): Promise<PersonasPersona> {
  const result = unwrap(await personasRpc<{ success: boolean; persona?: PersonasPersona }>(scope, 'personas.revise', { personaId, patch }))

  if (!result.persona) {
    throw new Error(`Persona not found: ${personaId}`)
  }

  return result.persona
}

export async function dismissPersona(personaId: string, scope?: ProfileScope): Promise<void> {
  unwrap(await personasRpc<{ success: boolean }>(scope, 'personas.dismiss', { personaId }))
}

export async function getPersonasRoster(scope?: ProfileScope): Promise<PersonasRosterEntry[]> {
  const result = unwrap(await personasRpc<{ success: boolean; roster?: PersonasRosterEntry[] }>(scope, 'personas.roster'))

  return result.roster ?? []
}

export async function getPersonaHome(personaId: string, scope?: ProfileScope): Promise<{ personaId: string; conversationId: string } | null> {
  const result = unwrap(await personasRpc<{ success: boolean; home?: { personaId: string; conversationId: string } | null }>(scope, 'personas.home', { personaId }))

  return result.home ?? null
}

export async function setPersonaHome(personaId: string, conversationId: string, scope?: ProfileScope): Promise<{ personaId: string; conversationId: string }> {
  const result = unwrap(await personasRpc<{ success: boolean; home?: { personaId: string; conversationId: string } }>(scope, 'personas.home', { personaId, conversationId }))

  if (!result.home) {
    throw new Error(`Persona not found: ${personaId}`)
  }

  return result.home
}

export async function invokePersona(personaId: string, prompt: string, conversationId?: string | null, scope?: ProfileScope): Promise<{ personaId: string; output: string; conversationId: string | null }> {
  return unwrap(await personasRpc<{ success: boolean } & { personaId: string; output: string; conversationId: string | null }>(scope, 'personas.invoke', { personaId, prompt, conversationId: conversationId ?? null }))
}

export async function setPersonaFace(personaId: string, face: PersonasFace, scope?: ProfileScope): Promise<PersonasPersona> {
  const result = unwrap(await personasRpc<{ success: boolean; persona?: PersonasPersona }>(scope, 'personas.setFace', { personaId, face }))

  if (!result.persona) {
    throw new Error(`Persona not found: ${personaId}`)
  }

  return result.persona
}

export async function listHabits(includeDisabled: boolean, scope?: ProfileScope): Promise<{ personaId: string; habit: PersonasHabit }[]> {
  const result = unwrap(await personasRpc<{ success: boolean; habits?: { personaId: string; habit: PersonasHabit }[] }>(scope, 'habits.list', { includeDisabled }))

  return result.habits ?? []
}

export async function placeHabit(personaId: string, habit: { id: string; displayName: string; schedule: string; prompt: string }, scope?: ProfileScope): Promise<PersonasHabit> {
  const result = unwrap(await personasRpc<{ success: boolean; habit?: PersonasHabit }>(scope, 'habits.place', { personaId, habit }))

  if (!result.habit) {
    throw new Error('Habit was not placed.')
  }

  return result.habit
}

export async function pauseHabit(personaId: string, habitId: string, scope?: ProfileScope): Promise<PersonasHabit> {
  const result = unwrap(await personasRpc<{ success: boolean; habit?: PersonasHabit }>(scope, 'habits.pause', { personaId, habitId }))

  if (!result.habit) {
    throw new Error(`Habit not found: ${habitId}`)
  }

  return result.habit
}

export async function dismissHabit(personaId: string, habitId: string, scope?: ProfileScope): Promise<void> {
  unwrap(await personasRpc<{ success: boolean }>(scope, 'habits.dismiss', { personaId, habitId }))
}

export async function listCircles(scope?: ProfileScope): Promise<PersonasCircle[]> {
  const result = unwrap(await personasRpc<{ success: boolean; circles?: PersonasCircle[] }>(scope, 'circles.list'))

  return result.circles ?? []
}

export async function createCircle(input: { id: string; displayName: string; seatPersonaIds: string[] }, scope?: ProfileScope): Promise<PersonasCircle> {
  const result = unwrap(await personasRpc<{ success: boolean; circle?: PersonasCircle }>(scope, 'circles.create', { circle: input }))

  if (!result.circle) {
    throw new Error('Circle was not created.')
  }

  return result.circle
}

export async function renameCircle(circleId: string, displayName: string, scope?: ProfileScope): Promise<PersonasCircle> {
  const result = unwrap(await personasRpc<{ success: boolean; circle?: PersonasCircle }>(scope, 'circles.rename', { circleId, displayName }))

  if (!result.circle) {
    throw new Error(`Circle not found: ${circleId}`)
  }

  return result.circle
}

export async function dismissCircle(circleId: string, scope?: ProfileScope): Promise<void> {
  unwrap(await personasRpc<{ success: boolean }>(scope, 'circles.dismiss', { circleId }))
}

export async function postToCircle(circleId: string, body: string, authorPersonaId: string, scope?: ProfileScope): Promise<PersonasCircle> {
  const result = unwrap(await personasRpc<{ success: boolean; circle?: PersonasCircle }>(scope, 'circles.post', { circleId, body, authorPersonaId }))

  if (!result.circle) {
    throw new Error(`Circle not found: ${circleId}`)
  }

  return result.circle
}

export async function chooseCircleSeat(circleId: string, seatPersonaIds: string[], scope?: ProfileScope): Promise<PersonasCircle> {
  const result = unwrap(await personasRpc<{ success: boolean; circle?: PersonasCircle }>(scope, 'circles.chooseSeat', { circleId, seatPersonaIds }))

  if (!result.circle) {
    throw new Error(`Circle not found: ${circleId}`)
  }

  return result.circle
}

export async function deliberateCircle(circleId: string, topic: string, scope?: ProfileScope): Promise<PersonasDeliberateResult> {
  const result = unwrap(await personasRpc<{ success: boolean; circle?: PersonasCircle; receipts?: PersonasDeliberateResult['receipts']; rounds?: number; settled?: boolean; needsHuman?: boolean }>(scope, 'circles.deliberate', { circleId, topic }))

  if (!result.circle) {
    throw new Error(`Circle not found: ${circleId}`)
  }

  return { circle: result.circle, receipts: result.receipts ?? [], rounds: result.rounds ?? 0, settled: result.settled ?? false, needsHuman: result.needsHuman ?? false }
}

export async function pauseCircle(circleId: string, scope?: ProfileScope): Promise<PersonasCircle> {
  const result = unwrap(await personasRpc<{ success: boolean; circle?: PersonasCircle }>(scope, 'circles.pause', { circleId }))

  if (!result.circle) {
    throw new Error(`Circle not found: ${circleId}`)
  }

  return result.circle
}

export async function resumeCircle(circleId: string, scope?: ProfileScope): Promise<PersonasCircle> {
  const result = unwrap(await personasRpc<{ success: boolean; circle?: PersonasCircle }>(scope, 'circles.resume', { circleId }))

  if (!result.circle) {
    throw new Error(`Circle not found: ${circleId}`)
  }

  return result.circle
}

export async function getAttentionSnapshot(scope?: ProfileScope): Promise<{ personas: readonly { personaId: string }[]; circles: readonly { circleId: string }[] }> {
  const result = unwrap(await personasRpc<{ success: boolean; personas?: readonly { personaId: string }[]; circles?: readonly { circleId: string }[] }>(scope, 'attention.snapshot'))

  return { personas: result.personas ?? [], circles: result.circles ?? [] }
}

export async function proposeForge(intent: string, forkFromId?: string | null, scope?: ProfileScope): Promise<PersonasForgeProposal> {
  const result = unwrap(await personasRpc<{ success: boolean; proposal?: PersonasForgeProposal }>(scope, 'personas.forge', { intent, forkFromId: forkFromId ?? null }))

  if (!result.proposal) {
    throw new Error('Forge did not return a proposal.')
  }

  return result.proposal
}

export async function exportPersona(personaId: string, scope?: ProfileScope): Promise<{ json: string }> {
  const result = unwrap(await personasRpc<{ success: boolean; json?: string }>(scope, 'personas.export', { personaId }))

  if (!result.json) {
    throw new Error(`Persona not found: ${personaId}`)
  }

  return { json: result.json }
}

export async function importPersona(json: string, id?: string, scope?: ProfileScope): Promise<PersonasPersona> {
  const result = unwrap(await personasRpc<{ success: boolean; persona?: PersonasPersona }>(scope, 'personas.import', { json, id }))

  if (!result.persona) {
    throw new Error('Persona was not imported.')
  }

  return result.persona
}

export async function getTheaRoster(scope?: ProfileScope): Promise<string> {
  const result = unwrap(await personasRpc<{ success: boolean; context?: string }>(scope, 'personas.theaRoster'))

  return result.context ?? ''
}

export async function theaDelegate(personaId: string, prompt: string, conversationId?: string | null, scope?: ProfileScope): Promise<{ personaId: string; output: string; conversationId: string | null }> {
  return unwrap(await personasRpc<{ success: boolean } & { personaId: string; output: string; conversationId: string | null }>(scope, 'personas.theaDelegate', { personaId, prompt, conversationId: conversationId ?? null }))
}

export async function swarmWorker(personaId: string, prompt: string, conversationId?: string | null, scope?: ProfileScope): Promise<{ worker: { agentId: string; name: string }; output: string; conversationId: string | null }> {
  return unwrap(await personasRpc<{ success: boolean } & { worker: { agentId: string; name: string }; output: string; conversationId: string | null }>(scope, 'personas.swarmWorker', { personaId, prompt, conversationId: conversationId ?? null }))
}
