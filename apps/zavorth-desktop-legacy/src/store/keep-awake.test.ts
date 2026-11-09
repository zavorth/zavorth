import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { storedBoolean } from '@/lib/storage'

import { $keepAwake, setKeepAwake } from './keep-awake'

const KEY = 'zavorth.presentation.keep_awake.v1'
const desktopWindow = window as unknown as { zavorthDesktop?: Window['zavorthDesktop'] }
const initialZavorthDesktop = desktopWindow.zavorthDesktop
const setKeepAwakeBridge = vi.fn()

beforeEach(() => {
  desktopWindow.zavorthDesktop = { setKeepAwake: setKeepAwakeBridge } as unknown as Window['zavorthDesktop']
  setKeepAwake(false)
  setKeepAwakeBridge.mockClear()
})

afterEach(() => {
  desktopWindow.zavorthDesktop = initialZavorthDesktop
})

describe('keep-awake store', () => {
  it('persists the pref and mirrors it to the main process', () => {
    setKeepAwake(true)
    expect($keepAwake.get()).toBe(true)
    expect(storedBoolean(KEY, false)).toBe(true)
    expect(setKeepAwakeBridge).toHaveBeenLastCalledWith(true)

    setKeepAwake(false)
    expect(storedBoolean(KEY, true)).toBe(false)
    expect(setKeepAwakeBridge).toHaveBeenLastCalledWith(false)
  })
})
