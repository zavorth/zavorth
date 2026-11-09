import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { $compactingSessions, setSessionCompacting } from '@/store/compaction'
import { type SessionTileDelegate, setSessionTileDelegate } from '@/store/session-states'
import { $sessionCumulativeSummary } from '@/store/tokenomics'

import { ContextCompactionNotice } from './ContextCompactionNotice'

describe('ContextCompactionNotice', () => {
  beforeEach(() => {
    $sessionCumulativeSummary.set(null)
    $compactingSessions.set({})
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('renders nothing when session is null', () => {
    const { container } = render(<ContextCompactionNotice sessionId={null} />)
    expect(container.firstChild).toBeNull()
  })

  it('renders nothing when usage is below threshold', () => {
    $sessionCumulativeSummary.set({
      sessionId: 'session-1',
      totalTokens: 50_000,
      totalInputTokens: 50_000,
      totalOutputTokens: 0,
      totalCacheReadTokens: 0,
      totalCostUsd: 0,
      totalSavedTokens: 0,
      turnsCount: 1
    })

    const { container } = render(<ContextCompactionNotice sessionId="session-1" thresholdPercentage={75} />)
    expect(container.firstChild).toBeNull()
  })

  it('renders notice when usage crosses threshold and triggers compaction on click', async () => {
    const executeSlashMock = vi.fn().mockResolvedValue(undefined)
    setSessionTileDelegate({
      archiveSession: vi.fn(),
      branchSession: vi.fn(),
      deleteSession: vi.fn(),
      executeSlash: executeSlashMock,
      interruptSession: vi.fn(),
      resumeTile: vi.fn(),
      submitToSession: vi.fn(),
      updateSession: vi.fn()
    } as unknown as SessionTileDelegate)

    $sessionCumulativeSummary.set({
      sessionId: 'session-1',
      totalTokens: 160_000,
      totalInputTokens: 160_000,
      totalOutputTokens: 0,
      totalCacheReadTokens: 0,
      totalCostUsd: 0,
      totalSavedTokens: 0,
      turnsCount: 1
    })

    render(<ContextCompactionNotice sessionId="session-1" thresholdPercentage={75} />)

    expect(screen.getByText(/Context allocation: 80%/)).toBeDefined()
    expect(screen.getByText(/160k \/ 200k tokens/)).toBeDefined()

    const compactButton = screen.getByText('Compact history')
    fireEvent.click(compactButton)

    expect(executeSlashMock).toHaveBeenCalledWith('/compact', 'session-1')
  })

  it('renders active compacting status while session is compacting', () => {
    setSessionCompacting('session-1', true)

    render(<ContextCompactionNotice sessionId="session-1" />)

    expect(screen.getByText(/Summarizing and compacting thread context/)).toBeDefined()
  })

  it('allows user to dismiss notice unless critical', () => {
    $sessionCumulativeSummary.set({
      sessionId: 'session-1',
      totalTokens: 154_000,
      totalInputTokens: 154_000,
      totalOutputTokens: 0,
      totalCacheReadTokens: 0,
      totalCostUsd: 0,
      totalSavedTokens: 0,
      turnsCount: 1
    })

    render(<ContextCompactionNotice sessionId="session-1" thresholdPercentage={75} />)
    expect(screen.getByText(/Context allocation: 77%/)).toBeDefined()

    const dismissButton = screen.getByLabelText('Dismiss notice')
    fireEvent.click(dismissButton)

    expect(screen.queryByText(/Context allocation: 77%/)).toBeNull()
  })
})
