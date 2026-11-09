// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { $terminalFontFamily, setTerminalFontFamilyFromConfig } from './terminal-font'
import { useTerminalFontController } from './use-terminal-font'

describe('useTerminalFontController dynamic synchronization', () => {
  afterEach(() => {
    setTerminalFontFamilyFromConfig('')
  })

  it('triggers xterm refresh and texture atlas eviction when font family updates', async () => {
    const mockTerminalInstance = {
      options: { fontFamily: 'fallback' },
      refresh: vi.fn(),
      rows: 18
    }

    const mockFitAddon = vi.fn()
    const mockClearTextureAtlas = vi.fn()

    const hookRefs = {
      fitRef: { current: mockFitAddon },
      termRef: { current: mockTerminalInstance },
      webglRef: { current: { clearTextureAtlas: mockClearTextureAtlas } }
    }

    const { result } = renderHook(() =>
      useTerminalFontController(hookRefs as unknown as Parameters<typeof useTerminalFontController>[0])
    )

    result.current.mountedRef.current = true
    act(() => {
      $terminalFontFamily.set('MesloLGS NF')
    })

    await waitFor(() => {
      expect(mockTerminalInstance.options.fontFamily).toContain('MesloLGS NF')
    })

    expect(mockFitAddon).toHaveBeenCalledOnce()
    expect(mockClearTextureAtlas).toHaveBeenCalledOnce()
    expect(mockTerminalInstance.refresh).toHaveBeenCalledWith(0, 17)
  })
})
