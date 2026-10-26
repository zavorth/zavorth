import type { DiscoveredAgentCandidate } from '../../../src/domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import { buildCandidateDiscoveryBatch, parseCandidateDiscoveryBatch } from '../../../src/domain/external-agents/discovery/CandidateDiscoveryBatch.js';

const FIXED_NOW = () => new Date('2026-06-01T12:00:00.000Z');

const CANDIDATES: readonly DiscoveredAgentCandidate[] = [
  {
    fingerprint: 'a'.repeat(64),
    sourceKind: 'workspace-manifest',
    evidence: ['workspace manifest listed the worker'],
  },
  {
    fingerprint: 'b'.repeat(64),
    sourceKind: 'mcp-config',
    evidence: ['mcp config server entry'],
  },
];

describe('CandidateDiscoveryBatch (discovery P1.b.1)', () => {
  it('builds the batch envelope with a deterministic id and injected clock', () => {
    const batch = buildCandidateDiscoveryBatch(CANDIDATES, { now: FIXED_NOW });
    expect(batch.collectedAt).toBe('2026-06-01T12:00:00.000Z');
    expect(batch.batchId).toMatch(/^disc-batch-2026-06-01T12-00-00-000Z-[a-f0-9]{8}$/);
    expect(batch.candidates).toEqual(CANDIDATES);
  });

  it('produces the same batchId for the same clock and candidates, and a different one otherwise', () => {
    const first = buildCandidateDiscoveryBatch(CANDIDATES, { now: FIXED_NOW });
    const second = buildCandidateDiscoveryBatch(CANDIDATES, { now: FIXED_NOW });
    expect(first.batchId).toBe(second.batchId);

    const later = buildCandidateDiscoveryBatch(CANDIDATES, { now: () => new Date('2026-06-01T13:00:00.000Z') });
    expect(later.batchId).not.toBe(first.batchId);

    const otherCandidates: readonly DiscoveredAgentCandidate[] = [CANDIDATES[0]];
    const fewer = buildCandidateDiscoveryBatch(otherCandidates, { now: FIXED_NOW });
    expect(fewer.batchId).not.toBe(first.batchId);
  });

  it('round-trips through the fail-closed parse', () => {
    const batch = buildCandidateDiscoveryBatch(CANDIDATES, { now: FIXED_NOW });
    const parsed = parseCandidateDiscoveryBatch(batch);
    expect(parsed).not.toBeNull();
    expect(parsed?.batchId).toBe(batch.batchId);
    expect(parsed?.collectedAt).toBe(batch.collectedAt);
    expect(parsed?.candidates).toEqual(CANDIDATES);
  });

  it('accepts an empty candidate list (the aggregator decides not to call the LLM)', () => {
    const batch = buildCandidateDiscoveryBatch([], { now: FIXED_NOW });
    expect(batch.candidates).toEqual([]);
    expect(parseCandidateDiscoveryBatch(batch)).not.toBeNull();
  });

  it('rejects unknown keys and prototype pollution fail-closed', () => {
    const batch = buildCandidateDiscoveryBatch(CANDIDATES, { now: FIXED_NOW });
    expect(parseCandidateDiscoveryBatch({ ...batch, extra: 1 })).toBeNull();

    const hostile: unknown = JSON.parse(
      `{"batchId":"disc-batch-x","collectedAt":"2026-06-01T12:00:00.000Z","candidates":[],"__proto__":{"polluted":true}}`,
    );
    expect(parseCandidateDiscoveryBatch(hostile)).toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('rejects the whole batch when any embedded candidate is invalid', () => {
    const batch = buildCandidateDiscoveryBatch(CANDIDATES, { now: FIXED_NOW });
    const withInvalidCandidate = {
      ...batch,
      candidates: [...CANDIDATES, { fingerprint: 'not-hex', sourceKind: 'mcp-config', evidence: ['x'] }],
    };
    expect(parseCandidateDiscoveryBatch(withInvalidCandidate)).toBeNull();
    expect(parseCandidateDiscoveryBatch({ ...batch, batchId: '' })).toBeNull();
    expect(parseCandidateDiscoveryBatch({ ...batch, candidates: 'nope' })).toBeNull();
  });

  it('defaults to the real clock when none is injected', () => {
    const batch = buildCandidateDiscoveryBatch([]);
    expect(Number.isFinite(Date.parse(batch.collectedAt))).toBe(true);
  });
});
