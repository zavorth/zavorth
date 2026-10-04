import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { clearNotifications, $notifications } from './notifications'
import {
  $reasoningEffortCap,
  governReasoningEffort,
  notifyReasoningEffortAdjusted,
  readReasoningEffortDecisionLog,
  readReasoningEffortReceipt,
  setReasoningEffortCap
} from './reasoning-effort-policy'

beforeEach(() => {
  localStorage.clear()
  clearNotifications()
  $reasoningEffortCap.set('')
})

afterEach(() => {
  localStorage.clear()
  clearNotifications()
  $reasoningEffortCap.set('')
})

describe('reasoning-effort-policy', () => {
  it('keeps only real levels as cap and clears on anything else', () => {
    setReasoningEffortCap('high')
    expect($reasoningEffortCap.get()).toBe('high')
    expect(localStorage.getItem('zavorth.reasoning.effort_cap')).toBe('high')

    setReasoningEffortCap('bogus')
    expect($reasoningEffortCap.get()).toBe('')
    expect(localStorage.getItem('zavorth.reasoning.effort_cap')).toBeNull()
  })

  it('clamps to the cap and records exactly what was applied', () => {
    setReasoningEffortCap('medium')

    const decision = governReasoningEffort('ultra')

    expect(decision).toMatchObject({ applied: 'medium', reason: 'capped', requested: 'ultra' })

    const receipt = readReasoningEffortReceipt()
    expect(receipt).toMatchObject({ applied: 'medium', reason: 'capped', cap: 'medium', version: 'reasoning-effort/v1' })
    expect(readReasoningEffortDecisionLog().at(-1)).toEqual(receipt)
  })

  it('passes level picks through untouched when no cap is set', () => {
    const decision = governReasoningEffort('high')

    expect(decision).toMatchObject({ applied: 'high', reason: 'as-requested' })
    expect(readReasoningEffortReceipt()).toMatchObject({ applied: 'high', reason: 'as-requested' })
  })

  it('explains a governed verdict and stays silent on as-requested', () => {
    setReasoningEffortCap('low')

    notifyReasoningEffortAdjusted(governReasoningEffort('xhigh'))

    const toast = $notifications.get()[0]
    expect(toast?.kind).toBe('info')
    expect(toast?.message).toContain('Low')

    clearNotifications()
    notifyReasoningEffortAdjusted(governReasoningEffort('minimal'))
    expect($notifications.get()).toEqual([])
  })
})
