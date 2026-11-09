import { describe, expect, it, vi } from 'vitest'
import { projectTreeViewportSize } from './tree'

describe('projectTreeViewportSize measurement calculation', () => {
  it('extracts dimensions from ResizeObserver contentRect without layout thrashing', () => {
    const targetElement = document.createElement('div')
    const layoutSpy = vi.spyOn(targetElement, 'getBoundingClientRect')
    const mockContentRect = { height: 480, width: 320 } as DOMRectReadOnly

    const calculatedDimensions = projectTreeViewportSize(
      [{ contentRect: mockContentRect, target: targetElement } as unknown as ResizeObserverEntry],
      targetElement
    )

    expect(calculatedDimensions).toEqual({ height: 480, width: 320 })
    expect(layoutSpy).not.toHaveBeenCalled()
  })

  it('safely falls back to getBoundingClientRect when observer entry is absent', () => {
    const targetElement = document.createElement('div')
    vi.spyOn(targetElement, 'getBoundingClientRect').mockReturnValue({
      height: 240,
      width: 160
    } as DOMRect)

    expect(projectTreeViewportSize([], targetElement)).toEqual({
      height: 240,
      width: 160
    })
  })
})
