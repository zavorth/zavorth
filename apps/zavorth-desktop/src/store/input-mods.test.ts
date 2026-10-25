import { beforeEach, describe, expect, it } from 'vitest'

import {
  $activeInputMods,
  applyInputModsPipeline,
  BUILTIN_INPUT_MODS,
  isModEnabled,
  setModEnabled,
  toggleModEnabled
} from './input-mods'

describe('input-mods store', () => {
  beforeEach(() => {
    $activeInputMods.set({
      transcript_denoiser: true,
      architecture_spec_normalizer: false,
      prompt_refiner: true
    })
  })

  it('provides built-in mods definitions', () => {
    expect(BUILTIN_INPUT_MODS.length).toBeGreaterThanOrEqual(3)
    expect(BUILTIN_INPUT_MODS.some(m => m.id === 'transcript_denoiser')).toBe(true)
    expect(BUILTIN_INPUT_MODS.some(m => m.id === 'architecture_spec_normalizer')).toBe(true)
  })

  it('checks, sets, and toggles mod states cleanly', () => {
    expect(isModEnabled('transcript_denoiser')).toBe(true)
    expect(isModEnabled('architecture_spec_normalizer')).toBe(false)

    setModEnabled('architecture_spec_normalizer', true)
    expect(isModEnabled('architecture_spec_normalizer')).toBe(true)

    const toggled = toggleModEnabled('transcript_denoiser')
    expect(toggled).toBe(false)
    expect(isModEnabled('transcript_denoiser')).toBe(false)
  })

  it('cleans speech-to-text verbal stutters when transcript_denoiser is enabled', () => {
    const raw = 'uhh preciso criar tipo assim uma tela com um botão err sabe né'
    const result = applyInputModsPipeline(raw)

    expect(result.modified).toBe(true)
    expect(result.appliedMods).toContain('transcript_denoiser')
    expect(result.text).not.toContain('tipo assim')
    expect(result.text).not.toContain('err')
    expect(result.text).toContain('preciso criar')
  })

  it('enriches prompt with engineering invariants when architecture_spec_normalizer is active', () => {
    setModEnabled('architecture_spec_normalizer', true)

    const raw = 'Refactor authentication flow to use session tokens'
    const result = applyInputModsPipeline(raw)

    expect(result.modified).toBe(true)
    expect(result.appliedMods).toContain('architecture_spec_normalizer')
    expect(result.text).toContain('ARCHITECTURAL REQUIREMENT:')
    expect(result.text).toContain('[Invariants: Strict typing, zero dead code, verify edge cases before completion]')
  })
})
