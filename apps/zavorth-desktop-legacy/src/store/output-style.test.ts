import { beforeEach, describe, expect, it } from 'vitest'

import {
  $defaultOutputStyle,
  $sessionOutputStyles,
  getEffectiveOutputStyle,
  getOutputStyleDirective,
  getOutputStylePromptAddendum,
  isValidOutputStyle,
  OUTPUT_STYLES,
  setOutputStyle
} from './output-style'

describe('output-style store', () => {
  beforeEach(() => {
    $sessionOutputStyles.set({})
    $defaultOutputStyle.set('default')
  })

  it('validates supported output styles', () => {
    expect(isValidOutputStyle('concise')).toBe(true)
    expect(isValidOutputStyle('senior')).toBe(true)
    expect(isValidOutputStyle('code_only')).toBe(true)
    expect(isValidOutputStyle('formal')).toBe(true)
    expect(isValidOutputStyle('explanatory')).toBe(true)
    expect(isValidOutputStyle('default')).toBe(true)
    expect(isValidOutputStyle('invalid_style')).toBe(false)
  })

  it('returns default style when none is pinned for session', () => {
    expect(getEffectiveOutputStyle('sess-1')).toBe('default')
    expect(getOutputStylePromptAddendum('sess-1')).toBeNull()
  })

  it('updates and persists output style per session', () => {
    setOutputStyle('sess-1', 'concise')
    expect(getEffectiveOutputStyle('sess-1')).toBe('concise')
    expect(getOutputStylePromptAddendum('sess-1')).toContain('STYLE DIRECTIVE: Provide direct, terse, and concise responses.')

    // Another session remains unaffected
    expect(getEffectiveOutputStyle('sess-2')).toBe('default')
  })

  it('returns proper directive for each non-default style', () => {
    for (const option of OUTPUT_STYLES) {
      const directive = getOutputStyleDirective(option.id)
      if (option.id === 'default') {
        expect(directive).toBeNull()
      } else {
        expect(directive).toBeDefined()
        expect(typeof directive).toBe('string')
        expect(directive!.startsWith('STYLE DIRECTIVE:')).toBe(true)
      }
    }
  })

  it('allows resetting back to default', () => {
    setOutputStyle('sess-1', 'senior')
    expect(getEffectiveOutputStyle('sess-1')).toBe('senior')

    setOutputStyle('sess-1', 'default')
    expect(getEffectiveOutputStyle('sess-1')).toBe('default')
  })
})
