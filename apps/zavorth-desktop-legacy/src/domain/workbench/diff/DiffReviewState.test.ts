import { describe, expect, it } from 'vitest'
import { DiffReviewState } from './DiffReviewState'

describe('DiffReviewState', () => {
  const original = 'first\nsecond\nthird'
  const modified = 'first\nMODIFIED\nthird'

  it('initializes with calculated hunks and default active index', () => {
    const state = new DiffReviewState(original, modified)
    expect(state.hunks.length).toBe(1)
    expect(state.activeHunkIndex).toBe(0)
    expect(state.activeHunk).not.toBeNull()
    expect(state.summary.additions).toBe(1)
    expect(state.summary.deletions).toBe(1)
  })

  it('cycles navigation across hunks safely', () => {
    const multiOrig = 'A\nB\nC\nD\nE\nF\nG\nH\nI\nJ'
    const multiMod = 'A\nCHANGED_1\nC\nD\nE\nF\nG\nCHANGED_2\nI\nJ'

    const state = new DiffReviewState(multiOrig, multiMod)
    expect(state.hunks.length).toBe(2)
    expect(state.activeHunkIndex).toBe(0)

    const nextState = state.nextHunk()
    expect(nextState.activeHunkIndex).toBe(1)

    const loopedState = nextState.nextHunk()
    expect(loopedState.activeHunkIndex).toBe(0)

    const prevState = loopedState.previousHunk()
    expect(prevState.activeHunkIndex).toBe(1)
  })

  it('accepts and rejects individual hunks and all hunks', () => {
    const state = new DiffReviewState(original, modified)
    const hunkId = state.hunks[0].id

    const acceptedState = state.acceptHunk(hunkId)
    expect(acceptedState.hunks[0].status).toBe('accepted')
    expect(acceptedState.computeResultContent()).toBe(modified)

    const rejectedState = state.rejectHunk(hunkId)
    expect(rejectedState.hunks[0].status).toBe('rejected')
    expect(rejectedState.computeResultContent()).toBe(original)

    const acceptAllState = state.acceptAll()
    expect(acceptAllState.hunks.every(h => h.status === 'accepted')).toBe(true)
    expect(acceptAllState.computeResultContent()).toBe(modified)

    const rejectAllState = state.rejectAll()
    expect(rejectAllState.hunks.every(h => h.status === 'rejected')).toBe(true)
    expect(rejectAllState.computeResultContent()).toBe(original)
  })
})
