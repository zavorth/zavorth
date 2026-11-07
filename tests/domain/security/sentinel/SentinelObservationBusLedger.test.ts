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

const tempDirs: string[] = [];

function isolatedLedger(): SentinelViolationLedger {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zav-bus-singleton-'));
  tempDirs.push(dir);
  return SentinelViolationLedger.getInstance({ dbPath: path.join(dir, 'sentinel.db') });
}

describe('the shared observation bus', () => {
  afterEach(() => {
    // The bus is a process singleton; drop it so one suite's subscription
    // cannot follow the next.
    resetSentinelObservationBus();
    SentinelViolationLedger.resetForTests();
  });

  it('is one instance for the whole process, so a publisher and the ledger meet', () => {
    expect(getSentinelObservationBus()).toBe(getSentinelObservationBus());
  });

  it('records a published observation into the ledger through the bus', () => {
    const ledger = isolatedLedger();
    getSentinelObservationBus();

    publishObservation({
      category: 'security',
      kind: 'tool-violation',
      summary: 'shell refused',
      personaId: 'analyst',
    });

    expect(ledger.count({ kind: 'observation' })).toBe(1);
  });

  it('routes an egress observation to the egress record, not the generic one', () => {
    const ledger = isolatedLedger();
    getSentinelObservationBus();

    publishObservation({
      category: 'security',
      kind: 'egress-denied',
      summary: 'persona did not declare evil.example.com',
      detail: { host: 'evil.example.com', method: 'GET' },
      personaId: 'analyst',
    });

    expect(ledger.count({ kind: 'egress' })).toBe(1);
    expect(ledger.count({ kind: 'observation' })).toBe(0);
    const [record] = ledger.list({ kind: 'egress' });
    expect(record?.host).toBe('evil.example.com');
    expect(record?.personaId).toBe('analyst');
  });

  it('records an egress permit with its host, so an allowed path is auditable too', () => {
    const ledger = isolatedLedger();
    getSentinelObservationBus();

    publishObservation({
      category: 'security',
      kind: 'egress-permitted',
      summary: 'known provider host',
      detail: { host: 'api.openai.com', method: 'POST' },
    });

    expect(ledger.count({ kind: 'egress', allowed: true })).toBe(1);
  });

  it('lets a publisher in one place reach the ledger without importing it', () => {
    const ledger = isolatedLedger();
    getSentinelObservationBus();

    // What a subsystem actually writes: one call, no ledger, no sink.
    publishObservation({ category: 'runtime', kind: 'heartbeat-missed', summary: 'x' });

    expect(ledger.count({ kind: 'observation' })).toBe(1);
  });
});
