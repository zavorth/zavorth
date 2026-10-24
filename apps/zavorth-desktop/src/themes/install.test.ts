import { describe, expect, it } from 'vitest'

import type { DesktopMarketplaceThemeResult } from '@/global'

import { luminance } from './color'
import { buildThemeFromMarketplace } from './install'

const makeThemeJson = (themeType: 'light' | 'dark', bg: string, fg: string) =>
  JSON.stringify({ type: themeType, colors: { 'editor.background': bg, 'editor.foreground': fg } })

const buildAnsiPalette = (accentRed: string) => ({
  'terminal.ansiBlack': '#000000',
  'terminal.ansiRed': accentRed,
  'terminal.ansiGreen': '#00aa00',
  'terminal.ansiYellow': '#aaaa00',
  'terminal.ansiBlue': '#0000aa',
  'terminal.ansiMagenta': '#aa00aa',
  'terminal.ansiCyan': '#00aaaa',
  'terminal.ansiWhite': '#aaaaaa'
})

const makeThemeJsonWithTerminal = (themeType: 'light' | 'dark', bg: string, fg: string, red: string) =>
  JSON.stringify({
    type: themeType,
    colors: { 'editor.background': bg, 'editor.foreground': fg, ...buildAnsiPalette(red) }
  })

describe('buildThemeFromMarketplace theme ingestion', () => {
  it('unifies light and dark variants into a cohesive dual-slot desktop theme', () => {
    const marketplacePayload: DesktopMarketplaceThemeResult = {
      extensionId: 'ryanolsonx.solarized',
      displayName: 'Solarized',
      themes: [
        { label: 'Solarized Light', uiTheme: 'vs', contents: makeThemeJson('light', '#fdf6e3', '#586e75') },
        { label: 'Solarized Dark', uiTheme: 'vs-dark', contents: makeThemeJson('dark', '#002b36', '#93a1a1') }
      ]
    }

    const compiledTheme = buildThemeFromMarketplace(marketplacePayload)

    expect(compiledTheme.label).toBe('Solarized')
    expect(compiledTheme.name).toBe('vsc-solarized')
    expect(compiledTheme.colors.background).toBe('#fdf6e3')
    expect(compiledTheme.darkColors?.background).toBe('#002b36')
    expect(luminance(compiledTheme.colors.background)).toBeGreaterThan(0.5)
    expect(luminance(compiledTheme.darkColors!.background)).toBeLessThan(0.5)
  })

  it('correctly maps light and dark variants even when dark variant appears first in order', () => {
    const payload: DesktopMarketplaceThemeResult = {
      extensionId: 'github.github-vscode-theme',
      displayName: 'GitHub Theme',
      themes: [
        { label: 'GitHub Dark Default', uiTheme: 'vs-dark', contents: makeThemeJson('dark', '#0d1117', '#e6edf3') },
        { label: 'GitHub Light Default', uiTheme: 'vs', contents: makeThemeJson('light', '#ffffff', '#1f2328') }
      ]
    }

    const compiled = buildThemeFromMarketplace(payload)
    expect(compiled.colors.background).toBe('#ffffff')
    expect(compiled.darkColors?.background).toBe('#0d1117')
  })

  it('mirrors identical color palette across both slots for single-variant extensions', () => {
    const payload: DesktopMarketplaceThemeResult = {
      extensionId: 'dracula-theme.theme-dracula',
      displayName: 'Dracula',
      themes: [{ label: 'Dracula', uiTheme: 'vs-dark', contents: makeThemeJson('dark', '#282a36', '#f8f8f2') }]
    }

    const compiled = buildThemeFromMarketplace(payload)
    expect(compiled.colors.background).toBe('#282a36')
    expect(compiled.darkColors).toBe(compiled.colors)
  })

  it('extracts variant ANSI terminal colors into mode-specific slots', () => {
    const payload: DesktopMarketplaceThemeResult = {
      extensionId: 'ryanolsonx.solarized',
      displayName: 'Solarized',
      themes: [
        {
          label: 'Solarized Light',
          uiTheme: 'vs',
          contents: makeThemeJsonWithTerminal('light', '#fdf6e3', '#586e75', '#dc322f')
        },
        {
          label: 'Solarized Dark',
          uiTheme: 'vs-dark',
          contents: makeThemeJsonWithTerminal('dark', '#002b36', '#93a1a1', '#ff5f56')
        }
      ]
    }

    const compiled = buildThemeFromMarketplace(payload)
    expect(compiled.terminal?.red).toBe('#dc322f')
    expect(compiled.darkTerminal?.red).toBe('#ff5f56')
  })

  it('shares terminal palette when only a single variant is supplied', () => {
    const payload: DesktopMarketplaceThemeResult = {
      extensionId: 'dracula-theme.theme-dracula',
      displayName: 'Dracula',
      themes: [
        { label: 'Dracula', uiTheme: 'vs-dark', contents: makeThemeJsonWithTerminal('dark', '#282a36', '#f8f8f2', '#ff5555') }
      ]
    }

    const compiled = buildThemeFromMarketplace(payload)
    expect(compiled.terminal?.red).toBe('#ff5555')
    expect(compiled.darkTerminal?.red).toBe('#ff5555')
  })

  it('leaves terminal undefined when theme contains no ANSI colors', () => {
    const payload: DesktopMarketplaceThemeResult = {
      extensionId: 'x.plain',
      displayName: 'Plain',
      themes: [{ label: 'Plain', uiTheme: 'vs-dark', contents: makeThemeJson('dark', '#101010', '#fafafa') }]
    }

    const compiled = buildThemeFromMarketplace(payload)
    expect(compiled.terminal).toBeUndefined()
    expect(compiled.darkTerminal).toBeUndefined()
  })

  it('rejects extensions containing an empty themes manifest', () => {
    expect(() => buildThemeFromMarketplace({ extensionId: 'sample.empty', displayName: 'Empty', themes: [] })).toThrow(
      /does not contribute/i
    )
  })
})
