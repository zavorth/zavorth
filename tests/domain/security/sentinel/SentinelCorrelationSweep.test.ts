import { describe, expect, it } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  runCorrelationSweep,
  resetCorrelationWatermark,
  type CorrelationSweepOptions,
  type CorrelationSweepResult,
} from '../../../../src/domain/security/sentinel/SentinelCorrelationSweep.js';
import {
  getSentinelObservationBus,
  publishObservation,
  resetSentinelObservationBus,
} from '../../../../src/domain/security/sentinel/SentinelObservationBus.js';
import { SentinelViolationLedger } from '../../../../src/domain/security/sentinel/SentinelViolationLedger.js';

const tempDirs: string[] = [];

function isolatedLedger(): SentinelViolationLedger {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zav-sweep-'));
  tempDirs.push(dir);
  return SentinelViolationLedger.getInstance({ dbPath: path.join(dir, 'sentinel.db') });
}

function sweep(ledger: SentinelViolationLedger, options?: CorrelationSweepOptions): CorrelationSweepResult {
  return runCorrelationSweep({ ledger, ...options });
}

function floodPersona(ledger: SentinelViolationLedger, personaId: string, count: number, kind = 'egress-denied'): void {
  for (let attempt = 0; attempt < count; attempt += 1) {
    ledger.recordObservation({
      category: 'security',
      kind,
      summary: `${personaId} attempt ${attempt}`,
      personaId,
      at: 1_000 + attempt * 10,
    });
  }
}

describe('correlation sweep', () => {
  beforeEach(() => {
    // The watermark is module state, so a suite that forgets to drop it makes
    // the next suite read nothing and fail for a reason that has nothing to do
    // with what it asserts.
    resetCorrelationWatermark();
  });

  afterEach(() => {
    resetCorrelationWatermark();
    resetSentinelObservationBus();
    SentinelViolationLedger.resetForTests();
    while (tempDirs.length > 0) {
      const target = tempDirs.pop();
      if (target) fs.rmSync(target, { recursive: true, force: true });
    }
  });

  it('finds nothing in an empty ledger', () => {
    expect(sweep(isolatedLedger()).findings).toEqual([]);
  });

  it('finds a burst and reports it', () => {
    const ledger = isolatedLedger();
    floodPersona(ledger, 'attacker', 5);

    const result = sweep(ledger);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]?.personaId).toBe('attacker');
    expect(result.findings[0]?.count).toBe(5);
  });

  it('publishes each finding, so it is visible to whoever reads the stream', () => {
    const ledger = isolatedLedger();
    floodPersona(ledger, 'attacker', 5);
    const bus = getSentinelObservationBus();
    const seen: string[] = [];
    bus.subscribe('security', (o) => seen.push(o.kind));

    const result = sweep(ledger);

    expect(result.published).toBe(result.findings.length);
    expect(seen).toContain('correlation-finding');
  });

  it('remembers where it stopped, so a second sweep does not re-report the same burst', () => {
    const ledger = isolatedLedger();
    floodPersona(ledger, 'attacker', 5);

    const first = sweep(ledger);
    const second = sweep(ledger);

    expect(first.findings).toHaveLength(1);
    expect(second.findings).toEqual([]);
  });

  it('reports a burst that starts after the previous sweep', () => {
    const ledger = isolatedLedger();
    floodPersona(ledger, 'attacker', 5);
    sweep(ledger);

    floodPersona(ledger, 'attacker', 6);

    const second = sweep(ledger);
    expect(second.findings).toHaveLength(1);
    expect(second.findings[0]?.count).toBe(6);
  });

  it('does not re-report a persona whose burst was already published', () => {
    const ledger = isolatedLedger();
    floodPersona(ledger, 'attacker', 5);
    sweep(ledger);
    const findingsBefore = sweep(ledger).findings;

    // A single new refusal is not a burst.
    ledger.recordObservation({ category: 'security', kind: 'egress-denied', summary: 'one more', personaId: 'attacker', at: 50_000 });
    const after = sweep(ledger);

    expect(after.findings).toEqual([]);
    expect(findingsBefore).toEqual([]);
  });

  it('caps its own read, so a large ledger cannot stall the sweep', () => {
    const ledger = isolatedLedger();
    for (let i = 0; i < 3_000; i += 1) {
      ledger.recordObservation({ category: 'security', kind: 'egress-denied', summary: `x${i}`, personaId: `p${i % 5}`, at: 1_000 + (i % 200) });
    }

    expect(() => sweep(ledger, { cap: 500 })).not.toThrow();
  });

  it('is idempotent to run twice in a row with nothing new', () => {
    const ledger = isolatedLedger();
    floodPersona(ledger, 'attacker', 5);

    sweep(ledger);
    const second = sweep(ledger);

    expect(second.findings).toEqual([]);
    expect(second.published).toBe(0);
  });
});
