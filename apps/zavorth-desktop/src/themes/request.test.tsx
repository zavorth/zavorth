import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { registry } from '@/contrib/registry'

import { __resetBackendSkinSync } from './backend-sync'
import { skinPref, ThemeProvider, useTheme } from './context'
import { midnightTheme } from './presets'
import { requestTheme } from './request'
import type { DesktopTheme } from './types'
import { THEMES_AREA } from './user-themes'

const readRootCssProperty = (propertyKey: string) =>
  window.document.documentElement.style.getPropertyValue(propertyKey)

describe('requestTheme imperative switching service', () => {
  let activeThemeContext: ReturnType<typeof useTheme>

  function ContextInspector() {
    activeThemeContext = useTheme()
    return null
  }

  const mountInspector = () =>
    render(
      <ThemeProvider>
        <ContextInspector />
      </ThemeProvider>
    )

  beforeEach(() => {
    window.localStorage.clear()
    __resetBackendSkinSync()
  })

  afterEach(cleanup)

  it('triggers theme changes without requiring component tree re-mounting', () => {
    mountInspector()

    let switchAccepted = false
    act(() => {
      switchAccepted = requestTheme('mono')
    })

    expect(switchAccepted).toBe(true)
    expect(activeThemeContext.themeName).toBe('mono')
  })

  it('persists imperatively chosen theme to current profile storage', () => {
    mountInspector()

    act(() => {
      requestTheme('midnight')
    })

    expect(skinPref.resolve('default')).toBe('midnight')
  })

  it('safely rejects unresolvable themes and preserves current surface styling', () => {
    mountInspector()

    act(() => {
      requestTheme('mono')
    })
    const previousForeground = readRootCssProperty('--theme-foreground')

    let invalidSwitchResult = true
    act(() => {
      invalidSwitchResult = requestTheme('non-existent-theme-identifier')
    })

    expect(invalidSwitchResult).toBe(false)
    expect(activeThemeContext.themeName).toBe('mono')
    expect(readRootCssProperty('--theme-foreground')).toBe(previousForeground)
  })

  it('switches to custom theme contributed dynamically through contribution registry', () => {
    const customTheme: DesktopTheme = {
      ...midnightTheme,
      description: 'Zavorth Custom Dark',
      label: 'Zavorth Custom Dark',
      name: 'zavorth-custom'
    }

    const unregister = registry.register({
      area: THEMES_AREA,
      data: customTheme,
      id: 'zavorth-custom'
    })

    mountInspector()

    let isApplied = false
    act(() => {
      isApplied = requestTheme('zavorth-custom')
    })

    expect(isApplied).toBe(true)
    expect(activeThemeContext.themeName).toBe('zavorth-custom')

    unregister()
  })
})
