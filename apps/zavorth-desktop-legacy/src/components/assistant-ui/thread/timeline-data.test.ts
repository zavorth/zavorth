import { describe, expect, it } from 'vitest'

import {
  activeTimelineIndex,
  deriveTimelineEntries,
  sameTimelineEntries,
  timelineBarWidth,
  timelinePreview
} from './timeline-data'

describe('Timeline Data Preview and Normalization', () => {
  it('collapses whitespace to a single line', () => {
    expect(timelinePreview('hello\n\n  world\tagain')).toBe('hello world again')
  })

  it('truncates with an ellipsis past the limit', () => {
    const previewResult = timelinePreview('abcdefghij', 5)
    expect(previewResult).toBe('abcd…')
    expect(previewResult.length).toBe(5)
  })
})

describe('Timeline Bar Geometry Calculation', () => {
  it('keeps active maximal and uses the same curve for hover', () => {
    expect(timelineBarWidth(10, 10, 50)).toBe(1)
    expect(timelineBarWidth(50, 10, 50)).toBe(1)
    expect(timelineBarWidth(11, 10, null)).toBe(timelineBarWidth(51, 10, 50))
  })

  it('does not change bars outside the local focus neighborhood', () => {
    expect(timelineBarWidth(30, 10, 50)).toBe(0.5)
    expect(timelineBarWidth(11, 10, null)).toBeGreaterThan(timelineBarWidth(12, 10, null))
    expect(timelineBarWidth(11, 0, 10.5)).toBe(timelineBarWidth(10, 0, 10.5))
  })
})

describe('Timeline Entries Derivation', () => {
  it('keeps non-empty user prompts in order', () => {
    expect(
      deriveTimelineEntries([
        { id: 'u1', role: 'user', text: 'first' },
        { id: 'a1', role: 'assistant', text: 'answer' },
        { id: 'u2', role: 'user', text: '  second  ' }
      ])
    ).toEqual([
      { id: 'u1', preview: 'first' },
      { id: 'u2', preview: 'second' }
    ])
  })

  it('drops blanks and background-process notifications', () => {
    expect(
      deriveTimelineEntries([
        { id: 'u1', role: 'user', text: '   ' },
        { id: 'u2', role: 'user', text: '[IMPORTANT: Background process 123 finished]' },
        { id: 'u3', role: 'user', text: 'real prompt' }
      ]).map(entry => entry.id)
    ).toEqual(['u3'])
  })
})

describe('Timeline Entry Equality and Stability', () => {
  const benchmarkEntries = [
    { id: 'u1', preview: 'first' },
    { id: 'u2', preview: 'second' }
  ]

  it('treats an identical derivation as unchanged, so the memo can reuse it', () => {
    expect(sameTimelineEntries(benchmarkEntries, [...benchmarkEntries.map(e => ({ ...e }))])).toBe(true)
  })

  it('detects a changed preview, id, or length', () => {
    expect(sameTimelineEntries(benchmarkEntries, [benchmarkEntries[0], { id: 'u2', preview: 'edited' }])).toBe(false)
    expect(sameTimelineEntries(benchmarkEntries, [benchmarkEntries[0], { id: 'u9', preview: 'second' }])).toBe(false)
    expect(sameTimelineEntries(benchmarkEntries, [benchmarkEntries[0]])).toBe(false)
  })

  it('is stable when a filtered-out prompt joins the transcript', () => {
    const enrichedWithNoise = deriveTimelineEntries([
      { id: 'u1', role: 'user', text: 'first' },
      { id: 'u2', role: 'user', text: 'second' },
      { id: 'u3', role: 'user', text: '[IMPORTANT: Background process 7 finished]' }
    ])

    expect(sameTimelineEntries(benchmarkEntries, enrichedWithNoise)).toBe(true)
  })
})

describe('Active Timeline Index Resolution', () => {
  it('returns the last prompt scrolled to or above the top edge', () => {
    expect(activeTimelineIndex([-400, -10, 320])).toBe(1)
  })

  it('falls back to the first rendered entry', () => {
    expect(activeTimelineIndex([null, 120, 480])).toBe(1)
    expect(activeTimelineIndex([null, null])).toBe(0)
  })
})
