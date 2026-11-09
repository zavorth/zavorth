import { describe, expect, it } from 'vitest'

import { resolveSessionRowClick } from './session-row-gesture'

const BASE_NO_MODIFIERS = { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false }
const CAPABILITY_WINDOW_ENABLED = { canOpenWindow: true }
const CAPABILITY_WINDOW_DISABLED = { canOpenWindow: false }

describe('Session Row Click Gesture Resolver', () => {
  it('resumes on a plain click', () => {
    expect(resolveSessionRowClick(BASE_NO_MODIFIERS, CAPABILITY_WINDOW_ENABLED)).toBe('resume')
  })

  it('pins on ⇧-click', () => {
    expect(resolveSessionRowClick({ ...BASE_NO_MODIFIERS, shiftKey: true }, CAPABILITY_WINDOW_ENABLED)).toBe('pin')
  })

  it('opens a new tab on ⌘/⌃-click', () => {
    expect(resolveSessionRowClick({ ...BASE_NO_MODIFIERS, metaKey: true }, CAPABILITY_WINDOW_ENABLED)).toBe('newTab')
    expect(resolveSessionRowClick({ ...BASE_NO_MODIFIERS, ctrlKey: true }, CAPABILITY_WINDOW_ENABLED)).toBe('newTab')
    expect(resolveSessionRowClick({ ...BASE_NO_MODIFIERS, ctrlKey: true }, CAPABILITY_WINDOW_DISABLED)).toBe('newTab')
  })

  it('opens a new window on ⌘/⌃+⇧-click when supported', () => {
    expect(resolveSessionRowClick({ ...BASE_NO_MODIFIERS, metaKey: true, shiftKey: true }, CAPABILITY_WINDOW_ENABLED)).toBe('newWindow')
    expect(resolveSessionRowClick({ ...BASE_NO_MODIFIERS, ctrlKey: true, shiftKey: true }, CAPABILITY_WINDOW_ENABLED)).toBe('newWindow')
  })

  it('falls back to a new tab for ⌘/⌃+⇧-click when windows are unavailable (web embed)', () => {
    expect(resolveSessionRowClick({ ...BASE_NO_MODIFIERS, metaKey: true, shiftKey: true }, CAPABILITY_WINDOW_DISABLED)).toBe('newTab')
  })

  it('archives on ⌥+⇧-click', () => {
    expect(resolveSessionRowClick({ ...BASE_NO_MODIFIERS, altKey: true, shiftKey: true }, CAPABILITY_WINDOW_ENABLED)).toBe('archive')
  })

  it('archives regardless of window support (archive needs no standalone window)', () => {
    expect(resolveSessionRowClick({ ...BASE_NO_MODIFIERS, altKey: true, shiftKey: true }, CAPABILITY_WINDOW_DISABLED)).toBe('archive')
  })

  it('does not archive on ⌥-click alone', () => {
    expect(resolveSessionRowClick({ ...BASE_NO_MODIFIERS, altKey: true }, CAPABILITY_WINDOW_ENABLED)).toBe('resume')
  })
})
