import { BatchDiscoveryTriageService } from '../../../src/infrastructure/discovery/BatchDiscoveryTriageService.js';
import type { DiscoveryTriageChat } from '../../../src/infrastructure/discovery/BatchDiscoveryTriageService.js';
import { buildCandidateDiscoveryBatch } from '../../../src/domain/external-agents/discovery/CandidateDiscoveryBatch.js';
import type { DiscoveredAgentCandidate } from '../../../src/domain/external-agents/discovery/DiscoveredAgentCandidate.js';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const C = 'c'.repeat(64);

function candidate(fingerprint: string, rawManifest: unknown): DiscoveredAgentCandidate {
  return {
    fingerprint,
    sourceKind: 'running-daemon',
    evidence: ['operating system reported running process'],
    rawManifest,
  };
}

function fingerprintOf(index: number): string {
  return String(index).padStart(64, '0');
}

const FIXED_NOW = () => new Date('2026-06-01T12:00:00.000Z');

describe('BatchDiscoveryTriageService (discovery P1.b.3)', () => {
  it('runs the full round trip: raw batch -> one LLM call -> classified candidates', async () => {
    const calls: string[] = [];
    const chat: DiscoveryTriageChat = {
      complete: async (prompt) => {
        calls.push(prompt);
        return JSON.stringify({
          assessments: [
            {
              fingerprint: A,
              verdict: 'agent',
              preferredTransport: 'cli',
              capabilities: ['tool.search', 'tool.patch'],
              operationalConstraints: ['requires terminal'],
              rationale: 'declares an agent identity with structured tools',
            },
            { fingerprint: B, verdict: 'os-utility', rationale: 'a version control utility' },
            { fingerprint: C, verdict: 'unrelated', rationale: 'no agent signals found' },
          ],
        });
      },
    };
    const service = new BatchDiscoveryTriageService({ chat });

    const batch = buildCandidateDiscoveryBatch(
      [candidate(A, { name: 'demo-agent' }), candidate(B, { name: 'git' }), candidate(C, { name: 'screensaver' })],
      { now: FIXED_NOW },
    );
    const report = await service.triage(batch);

    // The law of the batch: exactly ONE LLM call for the whole round.
    expect(calls).toHaveLength(1);
    expect(report.usedLlm).toBe(true);
    expect(report.warnings).toEqual([]);

    expect(report.approved).toHaveLength(1);
    expect(report.approved[0]?.candidate.fingerprint).toBe(A);
    expect(report.approved[0]?.assessment.preferredTransport).toBe('cli');
    expect(report.approved[0]?.assessment.capabilities).toEqual(['tool.search', 'tool.patch']);

    expect(report.discarded).toHaveLength(2);
    expect(report.discarded[0]).toMatchObject({ verdict: 'os-utility', rationale: 'a version control utility' });
    expect(report.discarded[1]).toMatchObject({ verdict: 'unrelated', rationale: 'no agent signals found' });

    // Prompt contract: JSON-only, closed fingerprint vocabulary.
    expect(calls[0]).toContain('Reply with JSON only');
    expect(calls[0]).toContain('Do not invent fingerprints');
    expect(calls[0]).toContain(A);
    expect(calls[0]).toContain(B);
    expect(calls[0]).toContain(C);
  });

  it('makes no LLM call for an empty batch', async () => {
    const calls: string[] = [];
    const chat: DiscoveryTriageChat = { complete: async (prompt) => { calls.push(prompt); return '{}'; } };
    const service = new BatchDiscoveryTriageService({ chat });

    const report = await service.triage(buildCandidateDiscoveryBatch([], { now: FIXED_NOW }));
    expect(calls).toEqual([]);
    expect(report.usedLlm).toBe(false);
    expect(report.approved).toEqual([]);
    expect(report.discarded).toEqual([]);
    expect(report.warnings).toEqual([]);
  });

  it('approves NOTHING without a chat runtime (fail-closed gate)', async () => {
    const service = new BatchDiscoveryTriageService({});
    const report = await service.triage(
      buildCandidateDiscoveryBatch([candidate(A, null), candidate(B, null)], { now: FIXED_NOW }),
    );

    expect(report.usedLlm).toBe(false);
    expect(report.approved).toEqual([]);
    expect(report.discarded).toHaveLength(2);
    expect(report.discarded[0]?.verdict).toBeNull();
    expect(report.discarded[0]?.rationale).toContain('no LLM chat runtime configured');
    expect(report.warnings).toEqual(['LLM triage unavailable: nothing approved fail-closed']);
  });

  it('soft-fails a throwing chat call without approving anything', async () => {
    const chat: DiscoveryTriageChat = {
      complete: async () => {
        throw new Error('socket hang up');
      },
    };
    const service = new BatchDiscoveryTriageService({ chat });

    const report = await service.triage(buildCandidateDiscoveryBatch([candidate(A, null)], { now: FIXED_NOW }));
    expect(report.usedLlm).toBe(true);
    expect(report.approved).toEqual([]);
    expect(report.warnings[0]).toContain('LLM triage failed: socket hang up');
  });

  it('rejects a non-JSON hallucinated response — nothing is approved', async () => {
    const chat: DiscoveryTriageChat = { complete: async () => 'the candidates look like agents to me' };
    const service = new BatchDiscoveryTriageService({ chat });

    const report = await service.triage(buildCandidateDiscoveryBatch([candidate(A, null)], { now: FIXED_NOW }));
    expect(report.approved).toEqual([]);
    expect(report.discarded[0]?.rationale).toContain('failed the strict schema');
    expect(report.warnings[0]).toContain('rejected by the strict schema');
  });

  it('discards hallucinated fingerprints and keeps the valid assessments', async () => {
    const hallucinated = 'f'.repeat(64);
    const chat: DiscoveryTriageChat = {
      complete: async () =>
        JSON.stringify({
          assessments: [
            { fingerprint: A, verdict: 'agent', rationale: 'declares agent identity' },
            { fingerprint: hallucinated, verdict: 'agent', rationale: 'invented' },
          ],
        }),
    };
    const service = new BatchDiscoveryTriageService({ chat });

    const report = await service.triage(buildCandidateDiscoveryBatch([candidate(A, null)], { now: FIXED_NOW }));
    expect(report.approved).toHaveLength(1);
    expect(report.approved[0]?.candidate.fingerprint).toBe(A);
    expect(report.warnings.join(' ')).toContain('discarded 1 hallucinated assessment(s)');
  });

  it('bounds the payload and marks out-of-bounds candidates as not assessed', async () => {
    const chat: DiscoveryTriageChat = {
      complete: async (prompt) =>
        JSON.stringify({
          assessments: Array.from({ length: 40 }, (_, index) => ({
            fingerprint: fingerprintOf(index),
            verdict: 'unrelated',
            rationale: 'not an agent',
          })).filter((assessment) => prompt.includes(assessment.fingerprint)),
        }),
    };
    const service = new BatchDiscoveryTriageService({ chat });

    const batch = buildCandidateDiscoveryBatch(
      Array.from({ length: 45 }, (_, index) => candidate(fingerprintOf(index), { name: `proc-${index}` })),
      { now: FIXED_NOW },
    );
    const report = await service.triage(batch);

    expect(report.warnings.join(' ')).toContain('bounded to 40 of 45 candidates');
    expect(report.approved).toEqual([]);
    expect(report.discarded).toHaveLength(45);
    const notAssessed = report.discarded.filter((entry) => entry.verdict === null);
    expect(notAssessed).toHaveLength(5);
    expect(notAssessed[0]?.rationale).toBe('not assessed by the LLM response');
  });

  it('keeps the first assessment when the LLM answers twice for one fingerprint', async () => {
    const chat: DiscoveryTriageChat = {
      complete: async () =>
        JSON.stringify({
          assessments: [
            { fingerprint: A, verdict: 'agent', rationale: 'first wins' },
            { fingerprint: A, verdict: 'os-utility', rationale: 'second ignored' },
          ],
        }),
    };
    const service = new BatchDiscoveryTriageService({ chat });

    const report = await service.triage(
      buildCandidateDiscoveryBatch([candidate(A, null), candidate(B, null)], { now: FIXED_NOW }),
    );
    expect(report.approved).toHaveLength(1);
    expect(report.approved[0]?.assessment.rationale).toBe('first wins');
    expect(report.discarded).toHaveLength(1);
    expect(report.discarded[0]?.candidate.fingerprint).toBe(B);
    expect(report.discarded[0]?.rationale).toBe('not assessed by the LLM response');
  });

  it('flags candidates missing from the LLM response as not assessed', async () => {
    const chat: DiscoveryTriageChat = {
      complete: async () => JSON.stringify({ assessments: [{ fingerprint: A, verdict: 'agent', rationale: 'ok' }] }),
    };
    const service = new BatchDiscoveryTriageService({ chat });

    const report = await service.triage(
      buildCandidateDiscoveryBatch([candidate(A, null), candidate(B, null)], { now: FIXED_NOW }),
    );
    expect(report.approved).toHaveLength(1);
    expect(report.discarded).toHaveLength(1);
    expect(report.discarded[0]?.verdict).toBeNull();
    expect(report.discarded[0]?.rationale).toBe('not assessed by the LLM response');
    expect(report.warnings).toEqual([]);
  });
});
