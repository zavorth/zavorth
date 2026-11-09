import { describe, expect, it } from 'vitest'
import { ESCAPE_PRIORITY, isTopEscapeLayer, pushEscapeLayer } from './escape-layers'

describe('escape-layers Hierarchy Coordinator', () => {
  it('reports top when no layers are registered', () => {
    expect(isTopEscapeLayer(ESCAPE_PRIORITY.narrowOverlay)).toBe(true)
  })

  it('yields lower priority layer to higher ones and regains top when higher releases', () => {
    const unmountOverlay = pushEscapeLayer(ESCAPE_PRIORITY.overlay)

    expect(isTopEscapeLayer(ESCAPE_PRIORITY.narrowOverlay)).toBe(false)
    expect(isTopEscapeLayer(ESCAPE_PRIORITY.overlay)).toBe(true)

    unmountOverlay()
    expect(isTopEscapeLayer(ESCAPE_PRIORITY.narrowOverlay)).toBe(true)
  })

  it('treats equal priority layers as top', () => {
    const unbind = pushEscapeLayer(ESCAPE_PRIORITY.zoneEditor)
    expect(isTopEscapeLayer(ESCAPE_PRIORITY.zoneEditor)).toBe(true)
    expect(isTopEscapeLayer(ESCAPE_PRIORITY.layoutEdit)).toBe(false)
    unbind()
  })

  it('accurately resolves highest priority across multiple registered layers', () => {
    const disposers = [
      pushEscapeLayer(ESCAPE_PRIORITY.narrowOverlay),
      pushEscapeLayer(ESCAPE_PRIORITY.layoutEdit),
      pushEscapeLayer(ESCAPE_PRIORITY.zoneEditor)
    ]

    expect(isTopEscapeLayer(ESCAPE_PRIORITY.zoneEditor)).toBe(true)
    expect(isTopEscapeLayer(ESCAPE_PRIORITY.layoutEdit)).toBe(false)

    disposers[2]()
    expect(isTopEscapeLayer(ESCAPE_PRIORITY.layoutEdit)).toBe(true)

    for (const dispose of disposers) {
      dispose()
    }
    expect(isTopEscapeLayer(ESCAPE_PRIORITY.narrowOverlay)).toBe(true)
  })
})
