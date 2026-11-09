import { JsonRpcGatewayError } from '@zavorth/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { $gateway } from './gateway'
import {
  $goalsBySession,
  applyGoalStatusText,
  clearSessionGoal,
  refreshSessionGoal,
  GoalOutputParser
} from './goals'
import { resetBackgroundPollingGuard } from './runtime-gone'

describe('Session Goal State Machine & Terminal Linger Cycle', () => {
  afterEach(() => {
    vi.useRealTimers()
    $goalsBySession.set({})
    $gateway.set(null as never)
    resetBackgroundPollingGuard()
  })

  it('records newly initialized goal state from CLI command text', () => {
    applyGoalStatusText('session_1', '⊙ Goal set (20-turn budget): ship sovereign desktop')

    expect($goalsBySession.get().session_1).toMatchObject({
      status: 'active',
      title: 'ship sovereign desktop'
    })
  })

  it('retains title while updating detail narrative across continuing and paused turns', () => {
    applyGoalStatusText('session_1', '⊙ Goal set (20-turn budget): ship sovereign desktop')
    applyGoalStatusText('session_1', '↻ Continuing toward goal (1/20): verifying compiler boundaries')

    expect($goalsBySession.get().session_1).toMatchObject({
      detail: 'Continuing toward goal (1/20): verifying compiler boundaries',
      status: 'active',
      title: 'ship sovereign desktop'
    })

    applyGoalStatusText('session_1', '⏸ Goal paused — 20/20 turns used. Use /goal resume to continue.')

    expect($goalsBySession.get().session_1).toMatchObject({
      status: 'paused',
      title: 'ship sovereign desktop'
    })
  })

  it('lingers achieved goals for 8000ms grace window prior to automated cleanup', () => {
    vi.useFakeTimers()

    applyGoalStatusText('session_1', '⊙ Goal set (20-turn budget): complete wave 2')
    applyGoalStatusText('session_1', '✓ Goal achieved: all store machines verified')

    expect($goalsBySession.get().session_1).toMatchObject({ status: 'done' })

    vi.advanceTimersByTime(7999)
    expect($goalsBySession.get().session_1).toBeDefined()

    vi.advanceTimersByTime(1)
    expect($goalsBySession.get().session_1).toBeUndefined()
  })

  it('purges goal record when prompt announces goal is cleared or absent', () => {
    applyGoalStatusText('session_1', '⊙ Goal set (20-turn budget): temporary goal')
    applyGoalStatusText('session_1', 'No active goal. Set one with /goal <text>.')

    expect($goalsBySession.get().session_1).toBeUndefined()
  })

  it('suppresses finished goal on hydration avoiding endless resurrection on mount', () => {
    applyGoalStatusText('session_1', '✓ Goal done (10 turns): finalized', { hydrate: true })
    expect($goalsBySession.get().session_1).toBeUndefined()
  })
})
