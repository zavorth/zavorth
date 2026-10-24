/**
 * Test suite: SurfaceVars
 * Sovereign Zavorth Desktop Verification Contract
 */
import { afterEach, describe, expect, it } from 'vitest'

import { chatSurfaceRoot, clearSurfaceVar, COMPOSER_HEIGHT_VAR, setSurfaceVar } from './surface-vars'

describe('surface measured-height vars', () => {
  afterEach(() => {
    document.documentElement.style.removeProperty(COMPOSER_HEIGHT_VAR)
    document.body.replaceChildren()
  })

  function surface() {
    const root = document.createElement('div')
    root.setAttribute('data-chat-surface', '')

    const publisher = document.createElement('div')
    root.append(publisher)
    document.body.append(root)

    return { publisher, root }
  }

  it('publishes onto the owning surface, not the document root', () => {
    const { publisher, root } = surface()

    setSurfaceVar(publisher, COMPOSER_HEIGHT_VAR, '176px')

    expect(root.style.getPropertyValue(COMPOSER_HEIGHT_VAR)).toBe('176px')
    expect(document.documentElement.style.getPropertyValue(COMPOSER_HEIGHT_VAR)).toBe('')
  })

  it('never poisons the document root from a detached publisher', () => {
    const { publisher } = surface()

    publisher.remove()
    setSurfaceVar(publisher, COMPOSER_HEIGHT_VAR, '176px')

    expect(document.documentElement.style.getPropertyValue(COMPOSER_HEIGHT_VAR)).toBe('')
  })

  it('never poisons the document root from a publisher outside any surface', () => {
    const orphan = document.createElement('div')
    document.body.append(orphan)

    setSurfaceVar(orphan, COMPOSER_HEIGHT_VAR, '176px')

    expect(document.documentElement.style.getPropertyValue(COMPOSER_HEIGHT_VAR)).toBe('')
  })

  it('reports no owner for an orphaned or unowned node', () => {
    const { publisher, root } = surface()
    expect(chatSurfaceRoot(publisher)).toBe(root)

    root.remove()
    expect(chatSurfaceRoot(publisher)).toBe(root)

    publisher.remove()
    expect(chatSurfaceRoot(publisher)).toBeNull()
    expect(chatSurfaceRoot(null)).toBeNull()
  })

  it('clears from the captured surface and tolerates a missing one', () => {
    const { publisher, root } = surface()
    setSurfaceVar(publisher, COMPOSER_HEIGHT_VAR, '176px')

    clearSurfaceVar(root, COMPOSER_HEIGHT_VAR)
    expect(root.style.getPropertyValue(COMPOSER_HEIGHT_VAR)).toBe('')

    expect(() => clearSurfaceVar(null, COMPOSER_HEIGHT_VAR)).not.toThrow()
    expect(document.documentElement.style.getPropertyValue(COMPOSER_HEIGHT_VAR)).toBe('')
  })
})
