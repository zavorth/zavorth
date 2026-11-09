import { describe, expect, it, vi } from 'vitest'
import {
  createHudSnapShortcut,
  DEFAULT_HUD_SNAP_SHORTCUT,
  HudSnapShortcutManager
} from './hud-snap-shortcut'
import type { GlobalShortcutLike } from './quick-entry'

function createMockGlobalShortcut(initialState: { allowRegister?: boolean; activeChords?: string[] } = {}) {
  const registeredChords = new Set<string>(initialState.activeChords ?? [])

  const globalShortcutMock: GlobalShortcutLike = {
    isRegistered: vi.fn((chord: string) => registeredChords.has(chord)),
    register: vi.fn((chord: string, _handler: () => void) => {
      if (initialState.allowRegister === false || registeredChords.has(chord)) {
        return false
      }
      registeredChords.add(chord)
      return true
    }),
    unregister: vi.fn((chord: string) => {
      registeredChords.delete(chord)
    })
  }

  return { globalShortcutMock, registeredChords }
}

describe('HUD Snap Shortcut Registration & Conflict Management', () => {
  it('successfully binds default system accelerator when available', () => {
    const onTrigger = vi.fn()
    const { globalShortcutMock } = createMockGlobalShortcut()

    const shortcutController = createHudSnapShortcut(globalShortcutMock, onTrigger)
    const success = shortcutController.register()

    expect(success).toBe(true)
    expect(globalShortcutMock.isRegistered(DEFAULT_HUD_SNAP_SHORTCUT)).toBe(true)
  })

  it('unregisters active accelerator upon disposal', () => {
    const onTrigger = vi.fn()
    const { globalShortcutMock } = createMockGlobalShortcut()
    const shortcutManager = new HudSnapShortcutManager(globalShortcutMock, onTrigger)

    shortcutManager.register()
    expect(globalShortcutMock.isRegistered(DEFAULT_HUD_SNAP_SHORTCUT)).toBe(true)

    shortcutManager.dispose()
    expect(globalShortcutMock.isRegistered(DEFAULT_HUD_SNAP_SHORTCUT)).toBe(false)
  })

  it('declines registration gracefully when shortcut accelerator is already reserved', () => {
    const onTrigger = vi.fn()
    const { globalShortcutMock } = createMockGlobalShortcut({ activeChords: [DEFAULT_HUD_SNAP_SHORTCUT] })
    const controller = createHudSnapShortcut(globalShortcutMock, onTrigger)

    expect(controller.register()).toBe(false)
  })
})
