import { describe, it, expect } from 'vitest'
import {
  hudWindowingView,
  linuxOzoneBackend,
  resolveHudWindowing,
  HudPlatformProfileResolver
} from './hud-windowing'

const X11_MOCK_ENV = { DISPLAY: ':0', XDG_SESSION_TYPE: 'x11' }
const WAYLAND_MOCK_ENV = { WAYLAND_DISPLAY: 'wayland-0', XDG_SESSION_TYPE: 'wayland' }
const HYBRID_XWAYLAND_ENV = { DISPLAY: ':0', WAYLAND_DISPLAY: 'wayland-0', XDG_SESSION_TYPE: 'wayland' }

describe('HUD Windowing Strategy & Ozone Platform Matrix', () => {
  it('assigns unified click-through and client-drag profile to macOS and Windows hosts', () => {
    for (const osPlatform of ['darwin', 'win32'] as const) {
      const profile = resolveHudWindowing(osPlatform, WAYLAND_MOCK_ENV, ['--ozone-platform=wayland'])

      expect(profile.backend).toBe(osPlatform === 'darwin' ? 'cocoa' : 'win32')
      expect(profile.input).toBe('click-through')
      expect(profile.move).toBe('renderer')
      expect(profile.clientPlacement).toBe(true)
      expect(profile.controlDrag).toBe(false)
      expect(profile.workspaceTransfer).toBe(false)
      expect(profile.cursorFeed).toBe(false)
      expect(profile.ignoreMouse).toBe(true)
    }
  })

  it('configures solid non-click-through mode under Linux X11 display servers', () => {
    const profile = resolveHudWindowing('linux', X11_MOCK_ENV, [])

    expect(profile.backend).toBe('x11')
    expect(profile.input).toBe('solid')
    expect(profile.move).toBe('renderer')
    expect(profile.clientPlacement).toBe(true)
    expect(profile.controlDrag).toBe(true)
    expect(profile.workspaceTransfer).toBe(true)
    expect(profile.cursorFeed).toBe(false)
    expect(profile.ignoreMouse).toBe(false)
  })

  it('configures compositor-delegated native drag and cursor feed under pure Wayland', () => {
    const profile = resolveHudWindowing('linux', WAYLAND_MOCK_ENV, [])

    expect(profile.backend).toBe('wayland')
    expect(profile.input).toBe('click-through')
    expect(profile.move).toBe('native-drag')
    expect(profile.clientPlacement).toBe(false)
    expect(profile.controlDrag).toBe(false)
    expect(profile.workspaceTransfer).toBe(false)
    expect(profile.cursorFeed).toBe(true)
    expect(profile.ignoreMouse).toBe(true)
  })

  it('respects Wayland session even when legacy DISPLAY variable is defined', () => {
    expect(linuxOzoneBackend(HYBRID_XWAYLAND_ENV, [])).toBe('wayland')
  })

  it('honors explicit command-line flags overriding environment hints', () => {
    expect(linuxOzoneBackend(WAYLAND_MOCK_ENV, ['--ozone-platform=x11'])).toBe('x11')
    expect(linuxOzoneBackend(X11_MOCK_ENV, ['--ozone-platform=wayland'])).toBe('wayland')
  })

  it('projects sanitized view slice for renderer consumption', () => {
    const profile = resolveHudWindowing('linux', WAYLAND_MOCK_ENV, [])
    const view = hudWindowingView(profile)

    expect(view.clientPlacement).toBe(false)
    expect(view.controlDrag).toBe(false)
    expect(view.nativeDrag).toBe(true)
    expect(view.solid).toBe(false)
    expect(view.workspaceTransfer).toBe(false)
  })
})
