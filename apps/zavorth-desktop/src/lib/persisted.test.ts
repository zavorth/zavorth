import { beforeEach, describe, expect, it } from 'vitest'
import { Codecs, persistentAtom } from './persisted'

let uniqueKeyCounter = 0
const generateUniqueStorageKey = () => `test.persisted.seq.${++uniqueKeyCounter}`

describe('persistentAtom Reactive Storage Adapter', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('hydrates initial state from pre-existing stored payload', () => {
    const storageKey = generateUniqueStorageKey()
    window.localStorage.setItem(storageKey, JSON.stringify({ count: 42 }))

    const stateAtom = persistentAtom<Record<string, number>>(storageKey, {})

    expect(stateAtom.get()).toEqual({ count: 42 })
  })

  it('performs zero write operations during instantiation to preserve offline storage integrity', () => {
    const storageKey = generateUniqueStorageKey()
    persistentAtom<Record<string, number>>(storageKey, {})

    expect(window.localStorage.getItem(storageKey)).toBeNull()
  })

  it('retains corrupt storage entries intact on load rather than clobbering with defaults', () => {
    const storageKey = generateUniqueStorageKey()
    window.localStorage.setItem(storageKey, '{ invalid: json ]')

    const stateAtom = persistentAtom<Record<string, number>>(storageKey, { fallbackValue: 10 })

    expect(stateAtom.get()).toEqual({ fallbackValue: 10 })
    expect(window.localStorage.getItem(storageKey)).toBe('{ invalid: json ]')
  })

  it('writes updated values to storage upon state mutation', () => {
    const storageKey = generateUniqueStorageKey()
    const stateAtom = persistentAtom<Record<string, number>>(storageKey, {})

    stateAtom.set({ activeCount: 99 })

    expect(window.localStorage.getItem(storageKey)).toBe(JSON.stringify({ activeCount: 99 }))
  })

  it('removes the storage key when codec yields null encoding', () => {
    const storageKey = generateUniqueStorageKey()
    window.localStorage.setItem(storageKey, JSON.stringify(['initial']))

    const stateAtom = persistentAtom<string[]>(storageKey, [], Codecs.stringArray)

    stateAtom.set([])

    expect(window.localStorage.getItem(storageKey)).toBeNull()
  })
})
