import { afterEach, describe, expect, it } from 'vitest'

import {
  ChatSurfaceGeometryCoordinator,
  chatSurfaceRoot,
  clearSurfaceVar,
  COMPOSER_HEIGHT_VAR,
  setSurfaceVar
} from './surface-vars'

describe('ChatSurfaceGeometryCoordinator', () => {
  afterEach(() => {
    document.documentElement.style.removeProperty(COMPOSER_HEIGHT_VAR)
    document.body.replaceChildren()
  })

  function instantiateTestSurfaceHierarchy() {
    const rootSurfaceElement = document.createElement('div')
    rootSurfaceElement.setAttribute('data-chat-surface', '')

    const innerPublishingElement = document.createElement('div')
    rootSurfaceElement.append(innerPublishingElement)
    document.body.append(rootSurfaceElement)

    return { innerPublishingElement, rootSurfaceElement }
  }

  it('binds style variables to the owning surface container rather than documentElement', () => {
    const { innerPublishingElement, rootSurfaceElement } = instantiateTestSurfaceHierarchy()

    setSurfaceVar(innerPublishingElement, COMPOSER_HEIGHT_VAR, '176px')

    expect(rootSurfaceElement.style.getPropertyValue(COMPOSER_HEIGHT_VAR)).toBe('176px')
    expect(document.documentElement.style.getPropertyValue(COMPOSER_HEIGHT_VAR)).toBe('')
  })

  it('prevents leakage into documentElement when target element is detached from DOM', () => {
    const { innerPublishingElement } = instantiateTestSurfaceHierarchy()

    innerPublishingElement.remove()
    setSurfaceVar(innerPublishingElement, COMPOSER_HEIGHT_VAR, '176px')

    expect(document.documentElement.style.getPropertyValue(COMPOSER_HEIGHT_VAR)).toBe('')
  })

  it('avoids global scope pollution for publisher elements lacking surface ancestors', () => {
    const unattachedElement = document.createElement('div')
    document.body.append(unattachedElement)

    setSurfaceVar(unattachedElement, COMPOSER_HEIGHT_VAR, '176px')

    expect(document.documentElement.style.getPropertyValue(COMPOSER_HEIGHT_VAR)).toBe('')
  })

  it('correctly resolves surface ancestry and handles null inputs safely', () => {
    const { innerPublishingElement, rootSurfaceElement } = instantiateTestSurfaceHierarchy()
    expect(chatSurfaceRoot(innerPublishingElement)).toBe(rootSurfaceElement)

    rootSurfaceElement.remove()
    expect(chatSurfaceRoot(innerPublishingElement)).toBe(rootSurfaceElement)

    innerPublishingElement.remove()
    expect(chatSurfaceRoot(innerPublishingElement)).toBeNull()
    expect(chatSurfaceRoot(null)).toBeNull()
  })

  it('clears scoped variables cleanly while handling absent targets gracefully', () => {
    const { innerPublishingElement, rootSurfaceElement } = instantiateTestSurfaceHierarchy()
    setSurfaceVar(innerPublishingElement, COMPOSER_HEIGHT_VAR, '176px')

    clearSurfaceVar(rootSurfaceElement, COMPOSER_HEIGHT_VAR)
    expect(rootSurfaceElement.style.getPropertyValue(COMPOSER_HEIGHT_VAR)).toBe('')

    expect(() => clearSurfaceVar(null, COMPOSER_HEIGHT_VAR)).not.toThrow()
    expect(document.documentElement.style.getPropertyValue(COMPOSER_HEIGHT_VAR)).toBe('')
  })
})
