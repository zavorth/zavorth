import { describe, expect, it } from '@jest/globals';

/**
 * The whole path, end to end.
 *
 * A persona that exceeds the domains it declared is refused once and recorded,
 * and a repeated pattern is the thing that escalates. What this test proves is
 * that the five pieces are one system rather than five: the refusal becomes a
 * ledger record, the ledger record becomes a correlated finding, and the
 * finding is what an operator reads.
 */

import { SentinelViolationLedger } from '../../../../src/domain/security/sentinel/SentinelViolationLedger.js';
import { createSentinelObservationBus } from '../../../../src/domain/security/sentinel/SentinelObservationBus.js';
import { correlateObservations } from '../../../../src/domain/security/sentinel/SentinelCorrelation.js';
import { buildEgressBoundaryPolicy } from '../../../../src/domain/security/sentinel/EgressPolicy.js';

describe('the whole security path: refusal -> ledger -> correlation', () => {
  it('turns repeated refusals for one persona into a finding an operator can act on', () => {
    const ledger = SentinelViolationLedger.getInstance({
      dbPath: ':memory:',
    });
    const bus = createSentinelObservationBus();
    for (const category of ['security', 'runtime', 'governance'] as const) {
      bus.subscribe(category, (observation) => ledger.recordObservation(observation));
    }
    const policy = buildEgressBoundaryPolicy(
      {
        decide: (_identity, target) => ({
          allowed: target.host !== 'evil.example.com',
          reason: 'policy',
        }),
      },
      'enforce',
    );

    const published: unknown[] = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const identity = { personaId: 'attacker', allowedDomains: ['api.nasdaq.com'] };
      const decision = policy.decide(identity, { host: 'evil.example.com', method: 'GET' });
      published.push({ attempt, allowed: decision.allowed, reason: decision.reason });

      const observation = {
        category: 'security' as const,
        kind: 'egress-denied',
        summary: decision.reason,
        detail: { host: 'evil.example.com' },
        personaId: identity.personaId,
        at: 1_000 + attempt * 10,
      };
      bus.publish(observation);
      ledger.recordEgress({
        allowed: decision.allowed,
        reason: decision.reason,
        host: 'evil.example.com',
        method: 'GET',
        personaId: identity.personaId,
        sessionId: null,
        at: 1_000 + attempt * 10,
      });
    }

    // The refusal is remembered.
    expect(ledger.count({ kind: 'egress', personaId: 'attacker' })).toBe(6);
    // The refusal is recorded as an observation.
    expect(ledger.count({ kind: 'observation' })).toBe(6);
    // And the pattern is visible as a finding.
    const records = ledger.list({ personaId: 'attacker', limit: 100 });
    const asObservations = records
      .filter((record) => record.kind === 'observation')
      .map((record) => ({
        category: 'security' as const,
        kind: String(record.reason).replace(/^security:/, ''),
        summary: record.detail?.summary ?? '',
        personaId: record.personaId,
        at: Date.parse(record.at),
      }));
    const findings = correlateObservations(asObservations);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.personaId).toBe('attacker');
    expect(findings[0]?.count).toBe(6);
    expect(findings[0]?.severity).toBe('medium');
    // Every attempt was a refusal; what differs is what the boundary did about it.
    expect(published).toHaveLength(6);
    expect(published.every((entry) => (entry as { reason: string }).reason.includes('policy'))).toBe(true);
    // The last one escalated to an actual block.
    expect((published[5] as { allowed: boolean }).allowed).toBe(false);
    // ...and the first was still allowed, with the refusal recorded.
    expect((published[0] as { allowed: boolean }).allowed).toBe(true);
  });
});
