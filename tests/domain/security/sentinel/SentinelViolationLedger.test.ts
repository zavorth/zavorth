import { afterEach, describe, expect, it } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  SentinelViolationLedger,
  type SentinelLedgerRecord,
} from '../../../../src/domain/security/sentinel/SentinelViolationLedger.js';
import type { EgressEvidence } from '../../../../src/domain/security/sentinel/EgressPolicy.js';

const tempDirs: string[] = [];

function makeLedger(): SentinelViolationLedger {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zav-sentinel-ledger-'));
  tempDirs.push(dir);
  return SentinelViolationLedger.getInstance({ dbPath: path.join(dir, 'sentinel.db') });
}

function egress(overrides: Partial<EgressEvidence> = {}): EgressEvidence {
  return {
    allowed: true,
    reason: 'known provider host',
    host: 'api.openai.com',
    method: 'POST',
    path: '/v1/chat',
    personaId: null,
    sessionId: null,
    at: Date.now(),
    ...overrides,
  };
}

describe('sentinel violation ledger', () => {
  afterEach(() => {
    SentinelViolationLedger.resetForTests();
    while (tempDirs.length > 0) {
      const target = tempDirs.pop();
      if (target) fs.rmSync(target, { recursive: true, force: true });
    }
  });

  it('pages newest first, so the tail is what an operator reads', () => {
    const ledger = makeLedger();

    ledger.recordViolation({ reason: 'tool circuit breaker tripped', details: { tool: 'shell' } });
    ledger.recordViolation({ reason: 'second' });

    expect(ledger.count()).toBe(2);
    const [newest] = ledger.list({ limit: 1 });
    expect(newest?.reason).toBe('second');
    const last = ledger.list({ limit: 1 })[0];
    expect(last?.reason).toBe('second');
  });

  it('records both outcomes of an egress decision', () => {
    const ledger = makeLedger();

    ledger.recordEgress(egress());
    ledger.recordEgress(egress({ allowed: false, reason: 'would refuse: persona did not declare evil.example.com', host: 'evil.example.com' }));

    expect(ledger.count({ kind: 'egress' })).toBe(2);
    const denied = ledger.list({ kind: 'egress', allowed: false });
    expect(denied).toHaveLength(1);
    expect(denied[0]?.reason).toContain('evil.example.com');
  });

  it('finds a refusal by the host that was refused', () => {
    const ledger = makeLedger();
    ledger.recordEgress(egress({ allowed: false, host: 'blocked.invalid', reason: 'would refuse: not a provider' }));

    expect(ledger.count({ kind: 'egress', host: 'blocked.invalid' })).toBe(1);
    expect(ledger.count({ kind: 'egress', host: 'other.invalid' })).toBe(0);
  });

  it('attributes a refusal to the persona whose identity was in scope', () => {
    const ledger = makeLedger();
    ledger.recordEgress(egress({
      allowed: false,
      host: 'api.openai.com',
      reason: 'persona did not declare api.openai.com',
      personaId: 'analyst',
      sessionId: 's-42',
    }));

    const [record] = ledger.list({ kind: 'egress', personaId: 'analyst' });
    expect(record?.personaId).toBe('analyst');
    expect(record?.sessionId).toBe('s-42');
  });

  it('counts what happened since a moment, so an operator can ask about a window', () => {
    const ledger = makeLedger();
    const before = new Date(Date.now() - 1000).toISOString();
    ledger.recordViolation({ reason: 'inside the window' });

    expect(ledger.count({ since: before })).toBe(1);
    expect(ledger.count({ since: new Date(Date.now() + 60_000).toISOString() })).toBe(0);
  });

  it('keeps every record, including the ones that were permitted', () => {
    const ledger = makeLedger();
    for (let i = 0; i < 5; i += 1) ledger.recordEgress(egress());

    expect(ledger.count({ kind: 'egress' })).toBe(5);
    expect(ledger.count({ kind: 'egress', allowed: false })).toBe(0);
  });

  it('is append-only: a fresh instance reads what the previous one wrote', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zav-sentinel-persist-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'sentinel.db');

    SentinelViolationLedger.getInstance({ dbPath }).recordViolation({ reason: 'written by one process' });
    SentinelViolationLedger.resetForTests();
    const reopened = SentinelViolationLedger.getInstance({ dbPath });

    expect(reopened.count()).toBe(1);
  });

  it('reports a total across every kind, so the ledger is one place not two', () => {
    const ledger = makeLedger();
    ledger.recordViolation({ reason: 'violation' });
    ledger.recordEgress(egress());
    ledger.recordEgress(egress());
    ledger.recordObservation({
      category: 'security',
      kind: 'tool-violation',
      summary: 'a tool was refused',
      personaId: 'analyst',
    });

    expect(ledger.count()).toBe(4);
    expect(ledger.count({ kind: 'violation' })).toBe(1);
    expect(ledger.count({ kind: 'observation' })).toBe(1);
  });

  it('stores a bussed observation with its identity and readable summary', () => {
    const ledger = makeLedger();

    ledger.recordObservation({
      category: 'security',
      kind: 'tool-violation',
      summary: 'shell refused by persona policy',
      detail: { tool: 'shell' },
      personaId: 'analyst',
      sessionId: 's-7',
    });

    const [record] = ledger.list({ kind: 'observation' });
    expect(record?.reason).toBe('security:tool-violation');
    expect(record?.personaId).toBe('analyst');
    expect(record?.detail).toMatchObject({ summary: 'shell refused by persona policy', tool: 'shell' });
  });

  it('caps the returned page so one read cannot drain memory', () => {
    const ledger = makeLedger();
    for (let i = 0; i < 200; i += 1) ledger.recordViolation({ reason: `x${i}` });

    const page = ledger.list({ limit: 50 });
    expect(page).toHaveLength(50);
    expect(ledger.count()).toBe(200);
  });

  it('exposes a stable record shape for whoever reads it', () => {
    const ledger = makeLedger();
    ledger.recordEgress(egress({ personaId: 'p1' }));

    const record = ledger.list({ limit: 1 })[0] as SentinelLedgerRecord;
    expect(record.kind).toBe('egress');
    expect(record.allowed).toBe(true);
    expect(record.host).toBe('api.openai.com');
    expect(record.method).toBe('POST');
    expect(typeof record.at).toBe('string');
  });
});
