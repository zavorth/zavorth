import { DEFAULT_REASONING_EFFORT, REASONING_EFFORT_VALUES } from '@zavorth/shared'
import { describe, expect, it } from 'vitest'

import { decideReasoningEffort, isThinkingEnabled, reasoningEffortLabel, reasoningEffortRank, resolveReasoningEffort } from './reasoning-effort'

describe('reasoning-effort', () => {
  it('labels every level it claims to support', () => {
    for (const effort of REASONING_EFFORT_VALUES) {
      expect(reasoningEffortLabel(effort)).not.toBe('')
    }

    expect(reasoningEffortLabel('')).toBe('')
    // Unknown values pass through rather than silently reading as a real level.
    expect(reasoningEffortLabel('bogus')).toBe('bogus')
  })

  it('treats empty as inherit and only `none` as off', () => {
    expect(isThinkingEnabled('none')).toBe(false)
    expect(isThinkingEnabled('high')).toBe(true)
    // Empty inherits the fallback, so an off fallback reads as off.
    expect(isThinkingEnabled('', 'none')).toBe(false)
    expect(isThinkingEnabled('', 'high')).toBe(true)
  })

  it('resolves a scale value: inherit, off, or clamp', () => {
    expect(resolveReasoningEffort('high')).toBe('high')
    // Empty inherits the profile default rather than snapping to medium.
    expect(resolveReasoningEffort('', 'ultra')).toBe('ultra')
    // Off selects nothing on the scale.
    expect(resolveReasoningEffort('none')).toBe('')
    expect(resolveReasoningEffort('bogus')).toBe(DEFAULT_REASONING_EFFORT)
  })

  it('ranks levels ascending by cost and flags unknown values', () => {
    expect(reasoningEffortRank('none')).toBe(0)
    expect(reasoningEffortRank('minimal')).toBeLessThan(reasoningEffortRank('medium'))
    expect(reasoningEffortRank('medium')).toBeLessThan(reasoningEffortRank('ultra'))
    expect(reasoningEffortRank('bogus')).toBe(-1)
  })

  it('governs a pick: as-requested, capped down, or fallback to the default', () => {
    expect(decideReasoningEffort('high', { cap: '' })).toEqual({
      applied: 'high',
      cap: '',
      reason: 'as-requested',
      requested: 'high'
    })

    expect(decideReasoningEffort('ultra', { cap: 'medium' })).toEqual({
      applied: 'medium',
      cap: 'medium',
      reason: 'capped',
      requested: 'ultra'
    })

    expect(decideReasoningEffort('bogus', { cap: '', defaultEffort: 'low' })).toEqual({
      applied: 'low',
      cap: '',
      reason: 'fallback',
      requested: 'bogus'
    })

    // Thinking off is the cheapest option there is — a cap never forces it on.
    expect(decideReasoningEffort('none', { cap: 'minimal' }).reason).toBe('as-requested')
    // Empty means inherit the default, not a cap violation.
    expect(decideReasoningEffort('', { cap: 'high', defaultEffort: 'minimal' })).toMatchObject({
      applied: 'minimal',
      reason: 'as-requested'
    })
    // An unrecognized cap is not a cap at all.
    expect(decideReasoningEffort('ultra', { cap: 'bogus' })).toMatchObject({
      applied: 'ultra',
      reason: 'as-requested'
    })
  })
})
