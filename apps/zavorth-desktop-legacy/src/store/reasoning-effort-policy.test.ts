import { beforeEach, describe, expect, it } from 'vitest'

import {
  $reasoningEffortCap,
  notifyReasoningEffortAdjusted,
  previewReasoningEffortDecision,
  setReasoningEffortCap
} from './reasoning-effort-policy'
import { $notifications, clearNotifications } from './notifications'

beforeEach(() => {
  localStorage.clear()
  clearNotifications()
  $reasoningEffortCap.set('')
})

describe('reasoning-effort-policy (mirror + preview only)', () => {
  it('keeps only real levels as the mirrored cap and clears on anything else', () => {
    setReasoningEffortCap('high')
    expect($reasoningEffortCap.get()).toBe('high')

    setReasoningEffortCap('bogus')
    expect($reasoningEffortCap.get()).toBe('')
    expect(localStorage.getItem('zavorth.reasoning.effort_cap')).toBeNull()
  })

  it('previews the engine verdict through the mirrored cap', () => {
    setReasoningEffortCap('medium')

    expect(previewReasoningEffortDecision('ultra')).toMatchObject({ applied: 'medium', reason: 'capped' })
    expect(previewReasoningEffortDecision('low')).toMatchObject({ applied: 'low', reason: 'as-requested' })

    setReasoningEffortCap('')
    expect(previewReasoningEffortDecision('ultra')).toMatchObject({ applied: 'ultra', reason: 'as-requested' })
  })

  it('explains an adjusted verdict and stays silent on as-requested', () => {
    setReasoningEffortCap('low')

    notifyReasoningEffortAdjusted(previewReasoningEffortDecision('xhigh'))

    const toast = $notifications.get()[0]
    expect(toast?.kind).toBe('info')
    expect(toast?.message).toContain('Low')

    clearNotifications()
    notifyReasoningEffortAdjusted(previewReasoningEffortDecision('minimal'))
    expect($notifications.get()).toEqual([])
  })
})
