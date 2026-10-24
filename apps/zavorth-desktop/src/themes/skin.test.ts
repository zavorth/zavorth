import { describe, expect, it } from 'vitest'

import { luminance, normalizeHex } from './color'
import { skinToDesktopTheme } from './skin'

const buildTestTheme = (themeName: string, themeColors: Record<string, string>) =>
  skinToDesktopTheme({ name: themeName, colors: themeColors })

describe('skinToDesktopTheme translation pipeline', () => {
  it('returns null when payload lacks either name or color mapping', () => {
    expect(skinToDesktopTheme({ name: 'incomplete-theme' })).toBeNull()
    expect(skinToDesktopTheme({ name: '', colors: { background: '#121212' } })).toBeNull()
  })

  it('maps ui accent tokens cohesively across interactive elements', () => {
    const skin = buildTestTheme('neon-cyber', {
      background: '#101020',
      ui_accent: '#ff33aa',
      banner_text: '#eeeeee'
    })!

    expect(skin.name).toBe('neon-cyber')
    expect(skin.colors.ring).toBe(skin.colors.primary)
    expect(skin.colors.midground).toBe(skin.colors.primary)
    expect(skin.colors).toBe(skin.darkColors)
  })

  it('falls back to status bar background when background color is omitted', () => {
    const skin = buildTestTheme('minimal-bar', {
      status_bar_bg: '#0b0b0b',
      banner_text: '#ffffff'
    })!

    expect(skin.colors.background).toBe('#0b0b0b')
    expect(skin.colors.foreground).toBe('#ffffff')
  })

  it('accurately classifies light and dark variants based on relative luminance', () => {
    const darkPalette = buildTestTheme('dark-sample', { background: '#111111', banner_text: '#eeeeee' })!
    const lightPalette = buildTestTheme('light-sample', { background: '#fafafa', banner_text: '#111111' })!

    expect(luminance(darkPalette.colors.background)).toBeLessThan(0.4)
    expect(luminance(lightPalette.colors.background)).toBeGreaterThan(0.4)
  })

  it('infers dark base palette when background is unspecified and text is light', () => {
    const skin = buildTestTheme('inferred-dark', { banner_text: '#eeeeee', ui_accent: '#33ccff' })!
    expect(luminance(skin.colors.background)).toBeLessThan(0.4)
  })

  it('correctly maps ui_error to normalized destructive color', () => {
    const skin = buildTestTheme('alert-skin', { background: '#101010', ui_error: '#ff5566' })!
    expect(skin.colors.destructive).toBe(normalizeHex('#ff5566'))
  })
})
