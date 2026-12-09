import { describe, expect, it } from 'vitest';
import {
  classifyLatencyTier,
  rankProvidersByLatency,
} from '../src/presentation/zones/settings/panels/ProviderLatencyRadarSection';
import type { ProviderRecord } from '../src/core/providers/ProviderContracts';

function makeProvider(id: string, name: string, latencyMs?: number): ProviderRecord {
  return {
    id,
    name,
    type: 'openai',
    baseUrl: 'https://api.example.com/v1',
    enabled: true,
    status: 'connected',
    models: [],
    latencyMs,
  };
}

describe('ProviderLatencyRadarSection ranking (Wave 3)', () => {
  it('ranks measured providers fastest-first and places unmeasured providers last', () => {
    const ranked = rankProvidersByLatency([
      makeProvider('slow', 'Slow AI', 1240),
      makeProvider('unmeasured', 'Alpha Unmeasured'),
      makeProvider('fast', 'Fast AI', 180),
      makeProvider('mid', 'Mid AI', 520),
    ]);

    expect(ranked.map((r) => r.provider.id)).toEqual(['fast', 'mid', 'slow', 'unmeasured']);
    expect(ranked[0]?.tier).toBe('fast');
    expect(ranked[1]?.tier).toBe('moderate');
    expect(ranked[2]?.tier).toBe('slow');
    expect(ranked[3]?.tier).toBe('unmeasured');
  });

  it('classifies boundary values cleanly', () => {
    expect(classifyLatencyTier(null)).toBe('unmeasured');
    expect(classifyLatencyTier(200)).toBe('fast');
    expect(classifyLatencyTier(500)).toBe('moderate');
    expect(classifyLatencyTier(1500)).toBe('slow');
  });
});
