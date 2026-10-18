import { performance } from 'node:perf_hooks';
import { ComposedCapabilitySearchAdapter } from '../../../src/domain/ecosystem/infrastructure/retrieval/ComposedCapabilitySearchAdapter.js';
import { BENCH_QUERIES, SCALE_NEEDLES, percentile, syntheticManifests } from './syntheticCapabilities.js';

/**
 * P6 — scale benchmark: 10k synthetic capabilities flow through the shared
 * composed retrieval index (two independent sources, union semantics) and
 * the planner-facing search latency is measured and gated. Budgets are
 * deliberately generous (the real measurements sit far below them): the
 * gate exists to catch SCALE REGRESSIONS, not to chase milliseconds.
 */
jest.setTimeout(120_000);

const TOTAL_CAPABILITIES = 10_000;
const SKILLS_SHARE = 4_000;

describe('Federation scale benchmark (P6: 10k capabilities)', () => {
  let composed: ComposedCapabilitySearchAdapter;

  beforeAll(async () => {
    composed = new ComposedCapabilitySearchAdapter();
    const all = syntheticManifests(TOTAL_CAPABILITIES);
    const indexStart = performance.now();
    await composed.forSource('skills').indexCapabilities(all.slice(0, SKILLS_SHARE));
    await composed.forSource('delegated-arsenal').indexCapabilities(all.slice(SKILLS_SHARE));
    const indexMs = performance.now() - indexStart;
    console.info(`[P6-bench] indexed ${TOTAL_CAPABILITIES} capabilities in ${Math.round(indexMs)}ms (two sources, union reindex)`);
  });

  it('keeps planner search latency within the regression budgets at p95 and p99', async () => {
    // Warm-up so JIT noise does not pollute the measurement window.
    for (const query of BENCH_QUERIES.slice(0, 5)) {
      await composed.search(query);
    }

    const samples: number[] = [];
    for (let round = 0; round < 2; round += 1) {
      for (const query of BENCH_QUERIES) {
        const start = performance.now();
        const results = await composed.search(query, { limit: 8 });
        samples.push(performance.now() - start);
        expect(Array.isArray(results)).toBe(true);
      }
    }
    samples.sort((left, right) => left - right);

    const p50 = percentile(samples, 0.5);
    const p95 = percentile(samples, 0.95);
    const p99 = percentile(samples, 0.99);
    console.info(
      `[P6-bench] search over ${TOTAL_CAPABILITIES}: samples=${samples.length} ` +
        `p50=${p50.toFixed(2)}ms p95=${p95.toFixed(2)}ms p99=${p99.toFixed(2)}ms`,
    );

    // Scale-regression budgets (10-20x above the real single-digit
    // measurements — flake-proof, yet impossible to miss a real blow-up).
    expect(p95).toBeLessThan(100);
    expect(p99).toBeLessThan(400);
  });

  it('still finds the known needles inside the 10k haystack', async () => {
    for (const { query, expectedId } of SCALE_NEEDLES) {
      const results = await composed.search(query, { limit: 8 });
      const ids = results.map((match) => match.capabilityId);
      expect(ids).toContain(expectedId);
    }
  });
});
