import { describe, expect, it } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  SentinelViolationLedger,
} from '../../../../src/domain/security/sentinel/SentinelViolationLedger.js';
import {
  createSentinelObservationBus,
} from '../../../../src/domain/security/sentinel/SentinelObservationBus.js';

const tempDirs: string[] = [];

function makeLedger(): SentinelViolationLedger {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zav-sentinel-teeth-'));
  tempDirs.push(dir);
  return SentinelViolationLedger.getInstance({ dbPath: path.join(dir, 'sentinel.db') });
}

describe('observation bus -> ledger, the whole path', () => {
  afterEach(() => {
    SentinelViolationLedger.resetForTests();
    while (tempDirs.length > 0) {
      const target = tempDirs.pop();
      if (target) fs.rmSync(target, { recursive: true, force: true });
    }
  });
  it('delivers a published observation into the persistent ledger', () => {
    const ledger = makeLedger();
    const bus = createSentinelObservationBus();
    for (const category of ['security', 'runtime', 'governance'] as const) {
      bus.subscribe(category, (observation) => ledger.recordObservation(observation));
    }

    bus.publish({
      category: 'security',
      kind: 'tool-violation',
      summary: 'shell refused by persona policy',
      detail: { tool: 'shell' },
      personaId: 'analyst',
    });

    expect(ledger.count({ kind: 'observation' })).toBe(1);
    const [record] = ledger.list({ kind: 'observation' });
    expect(record?.reason).toBe('security:tool-violation');
    expect(record?.personaId).toBe('analyst');
  });

  it('puts an egress refusal and a tool observation in the same place, under one query', () => {
    const ledger = makeLedger();
    const bus = createSentinelObservationBus();
    for (const category of ['security', 'runtime', 'governance'] as const) {
      bus.subscribe(category, (observation) => ledger.recordObservation(observation));
    }

    ledger.recordEgress({
      allowed: false,
      reason: 'persona did not declare evil.example.com',
      host: 'evil.example.com',
      method: 'GET',
      personaId: 'analyst',
      sessionId: 's-9',
      at: Date.now(),
    });
    bus.publish({
      category: 'security',
      kind: 'tool-violation',
      summary: 'shell refused',
      personaId: 'analyst',
    });

    // One question, one answer - the correlation the bus exists to make possible.
    const everythingForPersona = ledger.list({ personaId: 'analyst' });
    expect(everythingForPersona).toHaveLength(2);
    expect(everythingForPersona.map((r) => r.kind).sort()).toEqual(['egress', 'observation']);
  });
});
