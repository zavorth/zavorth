import { describe, expect, it } from 'vitest'
import { tabStripScrollLeft, type TabStripGeometry } from './tab-strip-scroll'

describe('tabStripScrollLeft calculation', () => {
  const createStripFixture = (overrides: Partial<TabStripGeometry> = {}) =>
    tabStripScrollLeft({
      clientWidth: 300,
      last: false,
      scrollLeft: 0,
      scrollWidth: 900,
      tabEnd: 0,
      tabStart: 0,
      ...overrides
    })

  it('scrolls cleanly to trailing terminus when targeting final tab', () => {
    expect(createStripFixture({ last: true, scrollLeft: 0, tabEnd: 880, tabStart: 780 })).toBe(600)
  })

  it('maintains existing scroll position when candidate tab is fully in viewport', () => {
    expect(createStripFixture({ scrollLeft: 200, tabEnd: 400, tabStart: 300 })).toBe(200)
  })

  it('aligns to tab start when target sits behind current scroll left offset', () => {
    expect(createStripFixture({ scrollLeft: 400, tabEnd: 200, tabStart: 100 })).toBe(100)
  })

  it('advances scroll offset minimally to reveal tab situated past right boundary', () => {
    expect(createStripFixture({ scrollLeft: 0, tabEnd: 450, tabStart: 350 })).toBe(150)
  })

  it('bounds scroll value strictly to allowable scroll dimensions', () => {
    expect(createStripFixture({ last: true, scrollWidth: 250 })).toBe(0)
    expect(createStripFixture({ scrollLeft: 0, tabEnd: 1200, tabStart: 1100 })).toBe(600)
  })
})
