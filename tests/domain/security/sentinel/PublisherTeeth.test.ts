import { describe, expect, it } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  getSentinelObservationBus,
  publishObservation,
  resetSentinelObservationBus,
} from '../../../../src/domain/security/sentinel/SentinelObservationBus.js';
import { SentinelViolationLedger } from '../../../../src/domain/security/sentinel/SentinelViolationLedger.js';
import { correlateObservations } from '../../../../src/domain/security/sentinel/SentinelCorrelation.js';

const tempDirs: string[] = [];

function isolatedLedger(): SentinelViolationLedger {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zav-pub-'));
  tempDirs.push(dir);
  return SentinelViolationLedger.getInstance({ dbPath: path.join(dir, 'sentinel.db') });
}

describe('the publishers reach the ledger through one path', () => {
  afterEach(() => {
    resetSentinelObservationBus();
    SentinelViolationLedger.resetForTests();
    while (tempDirs.length > 0) {
      const target = tempDirs.pop();
      if (target) fs.rmSync(target, { recursive: true, force: true });
    }
  });

  it('records a tool violation the tool breaker published', () => {
    const ledger = isolatedLedger();
    getSentinelObservationBus();

    // What the circuit breaker now writes: one call, no ledger import.
    publishObservation({
      category: 'security',
      kind: 'tool-violation',
      summary: 'identical consecutive calls to shell',
      detail: { source: 'tool-circuit-breaker' },
    });

    expect(ledger.count({ kind: 'observation' })).toBe(1);
    expect(ledger.list({ kind: 'observation' })[0]?.reason).toBe('security:tool-violation');
  });

  it('records untrusted channel ingress the runtime published', () => {
    const ledger = isolatedLedger();
    getSentinelObservationBus();

    publishObservation({
      category: 'security',
      kind: 'untrusted-content-ingested',
      summary: 'channel ingress marked session untrusted (telegram)',
      detail: { channelId: 'telegram', stage: 'ingress' },
      sessionId: 's-11',
    });

    expect(ledger.count({ kind: 'observation' })).toBe(1);
    expect(ledger.list({ kind: 'observation' })[0]?.sessionId).toBe('s-11');
  });

  it('records a persona tool refusal the guard published', () => {
    const ledger = isolatedLedger();
    getSentinelObservationBus();

    publishObservation({
      category: 'security',
      kind: 'tool-blocked-by-guard',
      summary: 'persona analyst tool shell blocked: mutating action while tainted',
      detail: { tool: 'shell', personaId: 'analyst' },
      personaId: 'analyst',
      sessionId: 's-3',
    });

    const [record] = ledger.list({ kind: 'observation', personaId: 'analyst' });
    expect(record?.reason).toBe('security:tool-blocked-by-guard');
    expect(record?.detail?.tool).toBe('shell');
  });

  it('correlates a burst of guard refusals for one persona into a finding', () => {
    const ledger = isolatedLedger();
    getSentinelObservationBus();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      publishObservation({
        category: 'security',
        kind: 'tool-blocked-by-guard',
        summary: `persona analyst blocked (attempt ${attempt})`,
        detail: { tool: 'shell', personaId: 'analyst' },
        personaId: 'analyst',
        at: 1_000 + attempt * 50,
      });
    }

    const records = ledger.list({ kind: 'observation', personaId: 'analyst', limit: 100 });
    const asObservations = records.map((record) => ({
      category: 'security' as const,
      kind: String(record.reason).replace(/^security:/, ''),
      summary: String(record.detail?.summary ?? ''),
      personaId: record.personaId,
      at: Date.parse(record.at),
    }));
    const findings = correlateObservations(asObservations);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.count).toBe(5);
    expect(findings[0]?.personaId).toBe('analyst');
  });

  it('keeps egress and tool refusals for one persona in a single queryable story', () => {
    const ledger = isolatedLedger();
    getSentinelObservationBus();

    publishObservation({
      category: 'security',
      kind: 'egress-denied',
      summary: 'persona did not declare evil.example.com',
      detail: { host: 'evil.example.com', method: 'GET' },
      personaId: 'analyst',
    });
    publishObservation({
      category: 'security',
      kind: 'tool-blocked-by-guard',
      summary: 'persona analyst blocked',
      detail: { tool: 'shell' },
      personaId: 'analyst',
    });

    const everything = ledger.list({ personaId: 'analyst' });
    expect(everything.map((r) => r.kind).sort()).toEqual(['egress', 'observation']);
  });
});
