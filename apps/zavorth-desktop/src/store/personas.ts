import { atom } from 'nanostores'

import type { ProfileScope } from '@/api/client'
import { capabilityScoped } from '@/api/client'
import * as personasApi from '@/api/personas'

export const $personas = atom<personasApi.PersonasPersona[]>([])
export const $personasRoster = atom<personasApi.PersonasRosterEntry[]>([])
export const $personasHabits = atom<{ personaId: string; habit: personasApi.PersonasHabit }[]>([])
export const $personasCircles = atom<personasApi.PersonasCircle[]>([])
export const $personasAttention = atom<{ personas: readonly { personaId: string }[]; circles: readonly { circleId: string }[] } | null>(null)
export const $personasLoading = atom(false)
export const $personasError = atom<string | null>(null)
export const $personasForgeProposal = atom<personasApi.PersonasForgeProposal | null>(null)

let generation = 0
let scopeKey = ''

function activateScope(next: string): void {
  if (next === scopeKey) {
    return
  }

  scopeKey = next
  generation += 1
}

export function personasScopeKey(scope?: ProfileScope): string {
  const { connectionId = null, profile = 'default' } = capabilityScoped(scope)

  return `${connectionId ?? 'ambient'}::${profile}`
}

export function invalidatePersonasRefresh(): void {
  generation += 1
}

export async function refreshPersonas(scope?: ProfileScope): Promise<void> {
  const next = personasScopeKey(scope)

  activateScope(next)
  generation += 1
  const mine = generation

  $personasLoading.set(true)
  $personasError.set(null)

  try {
    await Promise.all([
      personasApi.listPersonas(scope).then(personas => {
        if (mine === generation) {
          $personas.set(personas)
        }
      }),
      personasApi.getPersonasRoster(scope).then(roster => {
        if (mine === generation) {
          $personasRoster.set(roster)
        }
      }),
      personasApi.listHabits(true, scope).then(habits => {
        if (mine === generation) {
          $personasHabits.set(habits)
        }
      }),
      personasApi.listCircles(scope).then(circles => {
        if (mine === generation) {
          $personasCircles.set(circles)
        }
      }),
      personasApi.getAttentionSnapshot(scope).then(snapshot => {
        if (mine === generation) {
          $personasAttention.set(snapshot)
        }
      })
    ])
  } catch (error) {
    if (mine === generation) {
      $personasError.set(error instanceof Error ? error.message : String(error))
    }
  } finally {
    if (mine === generation) {
      $personasLoading.set(false)
    }
  }
}

export function setPersonas(personas: personasApi.PersonasPersona[]): void {
  $personas.set(personas)
}

export function setPersonasError(message: string | null): void {
  $personasError.set(message)
}

export async function proposeForge(intent: string, forkFromId?: string | null, scope?: ProfileScope): Promise<personasApi.PersonasForgeProposal> {
  $personasError.set(null)
  try {
    const proposal = await personasApi.proposeForge(intent, forkFromId, scope)

    $personasForgeProposal.set(proposal)

    return proposal
  } catch (error) {
    $personasError.set(error instanceof Error ? error.message : String(error))
    throw error
  }
}

export async function bringForgedProposal(proposal: personasApi.PersonasForgeProposal, scope?: ProfileScope): Promise<personasApi.PersonasPersona> {
  $personasError.set(null)
  try {
    const persona = await personasApi.bringPersonaIntoBeing({
      id: proposal.id,
      displayName: proposal.displayName,
      vocation: proposal.vocation,
      summary: proposal.summary ?? null,
      systemPrompt: proposal.systemPrompt,
      modelPreference: proposal.modelPreference ?? null,
      allowedTools: proposal.allowedTools ?? null,
      allowedDomains: proposal.allowedDomains ?? null,
      isolationMode: proposal.isolationMode,
    }, scope)

    $personasForgeProposal.set(null)
    await refreshPersonas(scope)

    return persona
  } catch (error) {
    $personasError.set(error instanceof Error ? error.message : String(error))
    throw error
  }
}
