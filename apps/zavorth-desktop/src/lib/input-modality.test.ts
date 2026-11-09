import { describe, expect, it } from 'vitest'
import { lastInputModality } from './input-modality'

describe('lastInputModality Tracker', () => {
  it('initializes to keyboard modality prior to interaction', () => {
    expect(lastInputModality()).toBe('keyboard')
  })

  it('updates modality dynamically based on the most recent event', () => {
    document.dispatchEvent(new Event('pointerdown'))
    expect(lastInputModality()).toBe('pointer')

    document.dispatchEvent(new Event('keydown'))
    expect(lastInputModality()).toBe('keyboard')
  })

  it('detects events intercepted by child stopPropagation via capture phase', () => {
    const buttonElement = document.createElement('button')
    document.body.append(buttonElement)

    buttonElement.addEventListener('pointerdown', evt => evt.stopPropagation())
    buttonElement.dispatchEvent(new Event('pointerdown', { bubbles: true }))

    expect(lastInputModality()).toBe('pointer')
    buttonElement.remove()
  })
})
