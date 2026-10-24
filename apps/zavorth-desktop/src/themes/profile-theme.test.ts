import { beforeEach, describe, expect, it } from 'vitest'

import { modePref, skinPref } from './context'
import { DEFAULT_SKIN_NAME } from './presets'

interface ProfilePreferenceBinding {
  resolve: (profileName: string) => string
  assign: (profileName: string, preferenceValue: string) => void
}

const preferenceScenarios = [
  {
    name: 'skin',
    pref: skinPref as unknown as ProfilePreferenceBinding,
    fallback: DEFAULT_SKIN_NAME,
    valA: 'ember',
    valB: 'catppuccin',
    invalidVal: 'unknown-skin'
  },
  {
    name: 'mode',
    pref: modePref as unknown as ProfilePreferenceBinding,
    fallback: 'system',
    valA: 'dark',
    valB: 'light',
    invalidVal: 'unknown-mode'
  }
]

describe.each(preferenceScenarios)('profile preference isolation: $name', ({ pref, fallback, valA, valB, invalidVal }) => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('provides default fallback for unconfigured profile namespaces', () => {
    expect(pref.resolve('default')).toBe(fallback)
    expect(pref.resolve('dev-workspace')).toBe(fallback)
  })

  it('maintains state partitions between distinct profiles', () => {
    pref.assign('dev-workspace', valA)
    pref.assign('default', valB)
    expect(pref.resolve('dev-workspace')).toBe(valA)
    expect(pref.resolve('default')).toBe(valB)
  })

  it('allows unassigned profiles to inherit default profile settings', () => {
    pref.assign('default', valA)
    expect(pref.resolve('unvisited-profile')).toBe(valA)
  })

  it('safely recovers to default fallback upon encountering corrupt storage state', () => {
    pref.assign('dev-workspace', invalidVal)
    expect(pref.resolve('dev-workspace')).toBe(fallback)
  })
})

describe('initial mode resolution on fresh workspace boot', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('aligns with host operating system instead of forcing static light mode', () => {
    expect(modePref.resolve('default')).toBe('system')
    expect(modePref.resolve('staging')).toBe('system')
  })

  it('respects explicitly recorded mode overrides', () => {
    modePref.assign('default', 'light')
    expect(modePref.resolve('default')).toBe('light')
  })
})
