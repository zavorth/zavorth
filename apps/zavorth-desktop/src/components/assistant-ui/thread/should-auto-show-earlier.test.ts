import { describe, expect, it } from 'vitest'

import { resolveShowEarlierAction, shouldAutoShowEarlier, TOP_EDGE_PX } from './transcript-window'

const baselineSettledTopState = {
  action: 'dom' as const,
  isAtBottom: false,
  loadSettled: true,
  restorePending: false,
  scrollTop: 0
}

describe('Auto Show Earlier Condition Evaluator', () => {
  it('pages only for a settled reader at the top edge with older content to show', () => {
    expect(shouldAutoShowEarlier(baselineSettledTopState)).toBe(true)
    expect(shouldAutoShowEarlier({ ...baselineSettledTopState, scrollTop: TOP_EDGE_PX })).toBe(true)
    expect(shouldAutoShowEarlier({ ...baselineSettledTopState, wheelDeltaY: -40 })).toBe(true)
    expect(shouldAutoShowEarlier({ ...baselineSettledTopState, action: resolveShowEarlierAction(0, true) })).toBe(true)

    expect(shouldAutoShowEarlier({ ...baselineSettledTopState, action: resolveShowEarlierAction(0, false) })).toBe(false)
    expect(shouldAutoShowEarlier({ ...baselineSettledTopState, loadSettled: false })).toBe(false)
    expect(shouldAutoShowEarlier({ ...baselineSettledTopState, restorePending: true })).toBe(false)
    expect(shouldAutoShowEarlier({ ...baselineSettledTopState, isAtBottom: true })).toBe(false)
    expect(shouldAutoShowEarlier({ ...baselineSettledTopState, scrollTop: TOP_EDGE_PX + 1 })).toBe(false)
    expect(shouldAutoShowEarlier({ ...baselineSettledTopState, wheelDeltaY: 40 })).toBe(false)
    expect(shouldAutoShowEarlier({ ...baselineSettledTopState, wheelDeltaY: 0 })).toBe(false)
  })
})
