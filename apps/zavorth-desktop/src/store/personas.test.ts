import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/personas', () => ({
  listPersonas: vi.fn(),
  getPersonasRoster: vi.fn(),
  listHabits: vi.fn(),
  listCircles: vi.fn(),
  getAttentionSnapshot: vi.fn(),
  describePersona: vi.fn(),
  bringPersonaIntoBeing: vi.fn(),
  revisePersona: vi.fn(),
  dismissPersona: vi.fn(),
  getPersonaHome: vi.fn(),
  setPersonaHome: vi.fn(),
  invokePersona: vi.fn(),
  setPersonaFace: vi.fn(),
  placeHabit: vi.fn(),
  pauseHabit: vi.fn(),
  dismissHabit: vi.fn(),
  createCircle: vi.fn(),
  renameCircle: vi.fn(),
  dismissCircle: vi.fn(),
  postToCircle: vi.fn(),
  chooseCircleSeat: vi.fn(),
  pauseCircle: vi.fn(),
  resumeCircle: vi.fn()
}))

import { listCircles, listHabits, listPersonas, getAttentionSnapshot, getPersonasRoster } from '@/api/personas'
import { $personas, $personasCircles, $personasError, $personasHabits, $personasLoading, $personasRoster, invalidatePersonasRefresh, personasScopeKey, refreshPersonas } from './personas'

const persona = {
  id: 'executor',
  displayName: 'Executor',
  vocation: 'Ships code',
  summary: null,
  systemPrompt: 'Ship it.',
  modelPreference: null,
  allowedTools: null,
  allowedDomains: null,
  isolationMode: 'direct' as const,
  posture: {},
  face: { seed: 'executor', archetype: 'ember', palette: 'ember', locked: false },
  home: null,
  habits: [],
  presentation: { collectionId: null, collectionName: null, shelved: false, pinned: false },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
}

beforeEach(() => {
  vi.mocked(listPersonas).mockResolvedValue([persona])
  vi.mocked(getPersonasRoster).mockResolvedValue([])
  vi.mocked(listHabits).mockResolvedValue([])
  vi.mocked(listCircles).mockResolvedValue([])
  vi.mocked(getAttentionSnapshot).mockResolvedValue({ personas: [], circles: [] })
  $personas.set([])
  $personasRoster.set([])
  $personasError.set(null)
})

describe('personasScopeKey', () => {
  it('keys ambient and explicit scopes apart', () => {
    expect(personasScopeKey()).toContain('ambient')
    expect(personasScopeKey({ connectionId: 'local', profile: 'default' })).toContain('local::default')
    expect(personasScopeKey('default')).not.toBe(personasScopeKey({ connectionId: 'local', profile: 'default' }))
  })
})

describe('refreshPersonas', () => {
  it('loads roster, habits, circles and attention in one refresh', async () => {
    await refreshPersonas()

    expect($personas.get()).toHaveLength(1)
    expect($personasLoading.get()).toBe(false)
    expect($personasError.get()).toBeNull()
    expect(listPersonas).toHaveBeenCalled()
    expect(getPersonasRoster).toHaveBeenCalled()
    expect(listHabits).toHaveBeenCalledWith(true, undefined)
    expect(listCircles).toHaveBeenCalled()
    expect(getAttentionSnapshot).toHaveBeenCalled()
  })

  it('surfaces backend failures without clobbering the last good roster', async () => {
    $personas.set([persona])
    vi.mocked(listCircles).mockRejectedValue(new Error('gateway offline'))

    await refreshPersonas()

    expect($personasError.get()).toBe('gateway offline')
    expect($personas.get()).toEqual([persona])
    expect($personasLoading.get()).toBe(false)
  })

  it('ignores a stale refresh after scope invalidation', async () => {
    invalidatePersonasRefresh()

    vi.mocked(listPersonas).mockResolvedValue([persona])
    await refreshPersonas()
    const first = $personas.get()

    invalidatePersonasRefresh()
    vi.mocked(listPersonas).mockResolvedValue([persona, { ...persona, id: 'librarian', displayName: 'Librarian' }])
    await refreshPersonas()

    expect($personas.get()).toHaveLength(2)
    expect(first).toHaveLength(1)
    expect($personasHabits.get()).toEqual([])
    expect($personasCircles.get()).toEqual([])
  })
})
