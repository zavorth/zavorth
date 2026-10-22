import { describe, expect, it, vi, beforeEach } from 'vitest'
import {
  $activeReasoningTelemetry,
  $sessionTokenomicsHistory,
  finishReasoningTurn,
  loadSessionSummary,
  startReasoningTurn,
  updateReasoningPhase,
  updateReasoningUsage
} from './tokenomics'

describe('tokenomics store', () => {
  beforeEach(() => {
    $activeReasoningTelemetry.set(null)
    $sessionTokenomicsHistory.set([])
  })

  it('initializes and updates active reasoning telemetry in real-time', () => {
    startReasoningTurn('turn-10', 'session-10', 'claude-3-7-sonnet')
    expect($activeReasoningTelemetry.get()).not.toBeNull()
    expect($activeReasoningTelemetry.get()?.turnId).toBe('turn-10')
    expect($activeReasoningTelemetry.get()?.phase).toBe('analyzing')

    updateReasoningPhase('executing')
    expect($activeReasoningTelemetry.get()?.phase).toBe('executing')

    updateReasoningUsage({ inputTokens: 4000, outputTokens: 800 })
    expect($activeReasoningTelemetry.get()?.usage.inputTokens).toBe(4000)
    expect($activeReasoningTelemetry.get()?.usage.outputTokens).toBe(800)
    expect($activeReasoningTelemetry.get()?.usage.totalTokens).toBe(4800)
  })

  it('finishes reasoning turn and saves tokenomics into history', async () => {
    startReasoningTurn('turn-11', 'session-11', 'gpt-4o')
    updateReasoningUsage({ inputTokens: 5000, outputTokens: 1000 })

    const result = await finishReasoningTurn()
    expect(result).not.toBeNull()
    expect(result?.turnId).toBe('turn-11')
    expect($sessionTokenomicsHistory.get().length).toBe(1)
  })

  it('computes session cumulative summary accurately in fallback mode', async () => {
    startReasoningTurn('turn-12', 'session-12', 'claude-3-7-sonnet')
    updateReasoningUsage({ inputTokens: 10_000, outputTokens: 2_000 })
    await finishReasoningTurn()

    await loadSessionSummary('session-12')
    // Verify cumulative
    expect($sessionTokenomicsHistory.get().length).toBe(1)
    expect($sessionTokenomicsHistory.get()[0].usage.totalTokens).toBe(12_000)
  })
})
