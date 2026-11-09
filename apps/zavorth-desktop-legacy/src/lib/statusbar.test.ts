import { describe, expect, it } from 'vitest'

import { cacheHitLabel, tokensPerSecondLabel } from '@/lib/statusbar'

const DEFAULT_METRICS = { calls: 0, input: 0, output: 0, total: 0 }

describe('statusbar usage formatters', () => {
  it('formats cache-hit ratio and throughput rate cleanly, handling missing metrics gracefully', () => {
    expect(cacheHitLabel(DEFAULT_METRICS)).toBe('')
    expect(tokensPerSecondLabel(DEFAULT_METRICS)).toBe('')

    expect(cacheHitLabel({ ...DEFAULT_METRICS, cache_hit_pct: 87 })).toBe('87%')
    expect(tokensPerSecondLabel({ ...DEFAULT_METRICS, avg_tps: 41.6 })).toBe('42 t/s')
  })
})
