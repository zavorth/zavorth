import { describe, expect, it } from 'vitest'

import type { SessionInfo } from '@/types/zavorth'

import { buildCronRunRows } from './run-timeline'

function run(over: Partial<SessionInfo>): SessionInfo {
  return {
    ended_at: null,
    id: 'run-1',
    input_tokens: 0,
    is_active: false,
    last_active: 0,
    message_count: 0,
    model: null,
    output_tokens: 0,
    preview: null,
    source: 'cron',
    started_at: 0,
    title: null,
    tool_call_count: 0,
    ...over
  }
}

describe('buildCronRunRows', () => {
  it('marks a run without an end stamp as running and never fakes a duration', () => {
    const [row] = buildCronRunRows([run({ is_active: true, started_at: 1_700_000_000 })])

    expect(row.state).toBe('running')
    expect(row.durationSeconds).toBeNull()
  })

  it('computes duration from start to end for finished runs', () => {
    const [row] = buildCronRunRows([run({ started_at: 1_700_000_000, ended_at: 1_700_000_095 })])

    expect(row.state).toBe('finished')
    expect(row.durationSeconds).toBe(95)
  })

  it('paints the engine verdict when the unified engine reports a status', () => {
    const [succeeded, failed, timedOut, cancelled] = buildCronRunRows([
      run({ id: 'a', run_status: 'success', duration_ms: 2_000, started_at: 100, ended_at: 200 }),
      run({ id: 'b', run_status: 'failed', error: 'boom', started_at: 90, ended_at: 95 }),
      run({ id: 'c', run_status: 'timed_out', started_at: 80, ended_at: 85 }),
      run({ id: 'd', run_status: 'cancelled', started_at: 70, ended_at: 75 })
    ])

    expect(succeeded.state).toBe('succeeded')
    expect(succeeded.durationSeconds).toBe(2)
    expect(failed.state).toBe('failed')
    expect(failed.error).toBe('boom')
    expect(timedOut.state).toBe('timed_out')
    expect(cancelled.state).toBe('cancelled')
  })

  it('stays verdict-free when the backend predates the unified engine', () => {
    const [row] = buildCronRunRows([run({ started_at: 1_700_000_000, ended_at: 1_700_000_030 })])

    expect(row.state).toBe('finished')
    expect(row.error).toBeNull()
  })

  it('prefers the engine-measured duration over wall-clock subtraction', () => {
    const [row] = buildCronRunRows([
      run({
        run_status: 'success',
        duration_ms: 4_500,
        started_at: 1_700_000_000,
        ended_at: 1_700_004_000
      })
    ])

    expect(row.durationSeconds).toBe(5)
  })

  it('orders newest first even when the payload arrives unordered', () => {
    const rows = buildCronRunRows([
      run({ id: 'old', started_at: 1_699_000_000 }),
      run({ id: 'new', started_at: 1_700_000_000 })
    ])

    expect(rows.map(row => row.id)).toEqual(['new', 'old'])
  })

  it('falls back through title, preview, then id for the row label', () => {
    const [withTitle, withPreview, withId] = buildCronRunRows([
      run({ id: 'a', title: '  Digest  ' }),
      run({ id: 'b', preview: 'first line of output' }),
      run({ id: 'c' })
    ])

    expect(withTitle.title).toBe('Digest')
    expect(withPreview.title).toBe('first line of output')
    expect(withId.title).toBe('c')
  })

  it('sums tokens and prefers actual cost over the estimate', () => {
    const [row] = buildCronRunRows([
      run({ actual_cost_usd: 0.42, estimated_cost_usd: 9.99, input_tokens: 120, output_tokens: 30 })
    ])

    expect(row.tokens).toBe(150)
    expect(row.costUsd).toBe(0.42)
  })

  it('keeps a null cost when the session never priced the run', () => {
    const [row] = buildCronRunRows([run({})])

    expect(row.costUsd).toBeNull()
  })
})
