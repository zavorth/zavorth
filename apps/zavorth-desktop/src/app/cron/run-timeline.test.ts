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
