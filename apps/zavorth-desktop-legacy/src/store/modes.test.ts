/**
 * modes.test.ts
 *
 * Test suite for modes reactive state in desktop.
 */

import { describe, it, expect, beforeEach } from 'vitest'
import {
  $currentMode,
  $availableModes,
  $activeModeDraft,
  $isDraftActivating,
  requestModeDraft,
  approveAndActivateMode,
  discardModeDraft,
  switchActiveMode,
  resetModesToDefault,
  NATIVE_CORE_MODES
} from './modes'

describe('modes reactive store', () => {
  beforeEach(() => {
    resetModesToDefault()
  })

  it('initializes with native core modes and core/build active', () => {
    expect($currentMode.get()).toBe('core/build')
    expect($availableModes.get()).toHaveLength(NATIVE_CORE_MODES.length)
    expect($activeModeDraft.get()).toBeNull()
    expect($isDraftActivating.get()).toBe(false)
  })

  it('creates and holds an active mode draft from natural language', () => {
    const draft = requestModeDraft('Security reviewer without file edits')
    expect(draft.id).toBe('custom/security-reviewer-without')
    expect($activeModeDraft.get()).toEqual(draft)
  })

  it('approves and activates a draft, switching the active mode', async () => {
    const draft = requestModeDraft('Documentation specialist')
    await approveAndActivateMode(draft)

    expect($activeModeDraft.get()).toBeNull()
    expect($currentMode.get()).toBe(draft.id)
    const available = $availableModes.get()
    expect(available.some(m => m.id === draft.id)).toBe(true)
  })

  it('discards an active draft cleanly', () => {
    requestModeDraft('Temporary draft')
    expect($activeModeDraft.get()).not.toBeNull()
    discardModeDraft()
    expect($activeModeDraft.get()).toBeNull()
  })

  it('switches between registered modes and throws for unknown ones', () => {
    switchActiveMode('core/plan')
    expect($currentMode.get()).toBe('core/plan')

    expect(() => switchActiveMode('nonexistent/mode')).toThrow(
      'Mode "nonexistent/mode" is not registered in available modes'
    )
  })
})
