import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { $hudAlwaysOnTop, loadHudAlwaysOnTop, setHudAlwaysOnTop } from './hud-always-on-top'

const desktopWindow = window as unknown as { zavorthDesktop?: Window['zavorthDesktop'] }
const initialZavorthDesktop = desktopWindow.zavorthDesktop

const getAlwaysOnTop = vi.fn<() => Promise<{ on: boolean }>>()
const setAlwaysOnTop = vi.fn<(on: boolean) => Promise<{ on: boolean }>>()

beforeEach(() => {
  getAlwaysOnTop.mockReset().mockResolvedValue({ on: false })
  setAlwaysOnTop.mockReset().mockResolvedValue({ on: false })
  $hudAlwaysOnTop.set(false)
  desktopWindow.zavorthDesktop = {
    hud: { getAlwaysOnTop, setAlwaysOnTop }
  } as unknown as Window['zavorthDesktop']
})

afterEach(() => {
  if (initialZavorthDesktop) {
    desktopWindow.zavorthDesktop = initialZavorthDesktop
  } else {
    delete desktopWindow.zavorthDesktop
  }
})

describe('loadHudAlwaysOnTop', () => {
  it('seeds the mirror from main’s persisted truth', async () => {
    getAlwaysOnTop.mockResolvedValue({ on: true })

    await expect(loadHudAlwaysOnTop()).resolves.toBe(true)
    expect($hudAlwaysOnTop.get()).toBe(true)
  })

  it('reads as OFF without the desktop bridge (web/dev shells)', async () => {
    delete desktopWindow.zavorthDesktop

    await expect(loadHudAlwaysOnTop()).resolves.toBe(false)
    expect($hudAlwaysOnTop.get()).toBe(false)
  })
})

describe('setHudAlwaysOnTop', () => {
  it('paints optimistically, then adopts the authoritative reply', async () => {
    setAlwaysOnTop.mockResolvedValue({ on: true })

    await expect(setHudAlwaysOnTop(true)).resolves.toBe(true)
    expect(setAlwaysOnTop).toHaveBeenCalledExactlyOnceWith(true)
    expect($hudAlwaysOnTop.get()).toBe(true)
  })

  it('adopts a main-corrected reply rather than the requested value', async () => {
    // Main keeps the old answer (e.g. the window refused the level change).
    setAlwaysOnTop.mockResolvedValue({ on: false })

    await expect(setHudAlwaysOnTop(true)).resolves.toBe(false)
    expect($hudAlwaysOnTop.get()).toBe(false)
  })

  it('rolls the optimistic flip back when main rejects the write', async () => {
    setAlwaysOnTop.mockRejectedValue(new Error('window is gone'))

    await expect(setHudAlwaysOnTop(true)).rejects.toThrow('window is gone')
    expect($hudAlwaysOnTop.get()).toBe(false)
  })

  it('fails closed without the desktop bridge', async () => {
    delete desktopWindow.zavorthDesktop

    await expect(setHudAlwaysOnTop(true)).rejects.toThrow('desktop bridge')
    expect($hudAlwaysOnTop.get()).toBe(false)
  })
})
