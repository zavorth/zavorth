import { describe, expect, test } from '@jest/globals';
import {
  CompanionSpendRecorder,
  type CompanionSpendLedgerPort,
} from '../../../src/infrastructure/companion/adapters/CompanionSpendRecorder.js';
import type { TelemetryLedgerRecord } from '../../../src/domain/surface/application/contracts/TelemetryLedgerContract.js';

type Row = Omit<TelemetryLedgerRecord, 'id'>;

function makeLedger(fail = false): { ledger: CompanionSpendLedgerPort; rows: Row[] } {
  const rows: Row[] = [];
  return {
    rows,
    ledger: {
      recordTurn: async (record) => {
        if (fail) throw new Error('ledger locked');
        rows.push(record);
      },
    },
  };
}

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('CompanionSpendRecorder', () => {
  test('stamps the central ledger with the companion actor and the current mode', async () => {
    const { ledger, rows } = makeLedger();
    const recorder = new CompanionSpendRecorder({
      ledger,
      resolveMode: () => 'active',
      now: () => new Date('2026-10-26T12:00:00.000Z'),
      idFactory: () => 'fixed',
    });

    recorder.onUsage({ promptTokens: 10, completionTokens: 5 });
    await flush();

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actor: 'thea',
      mode: 'active',
      sessionId: 'companion:active',
      promptTokens: 10,
      completionTokens: 5,
      totalTokens: 15,
      createdAt: '2026-10-26T12:00:00.000Z',
    });
    expect(rows[0].turnId.startsWith('companion-fixed-')).toBe(true);
  });

  test('folds cache counters into the prompt side', async () => {
    const { ledger, rows } = makeLedger();
    const recorder = new CompanionSpendRecorder({ ledger, resolveMode: () => 'active' });

    recorder.onUsage({ promptTokens: 10, completionTokens: 5, cacheReadTokens: 100, cacheWriteTokens: 20 });
    await flush();

    expect(rows[0].promptTokens).toBe(130);
    expect(rows[0].totalTokens).toBe(135);
  });

  test('never throws into the LLM caller when the ledger rejects', async () => {
    const { ledger } = makeLedger(true);
    const recorder = new CompanionSpendRecorder({ ledger, resolveMode: () => 'active' });

    expect(() => recorder.onUsage({ promptTokens: 1, completionTokens: 1 })).not.toThrow();
    await flush();
  });

  test('a mode resolver that throws degrades to unknown instead of losing the stamp', async () => {
    const { ledger, rows } = makeLedger();
    const recorder = new CompanionSpendRecorder({
      ledger,
      resolveMode: () => {
        throw new Error('mode file corrupt');
      },
    });

    recorder.onUsage({ promptTokens: 2, completionTokens: 3 });
    await flush();

    expect(rows).toHaveLength(1);
    expect(rows[0].mode).toBe('unknown');
  });

  test('each call produces a distinct turn id', async () => {
    const { ledger, rows } = makeLedger();
    const recorder = new CompanionSpendRecorder({ ledger, resolveMode: () => 'off' });

    recorder.onUsage({ promptTokens: 1, completionTokens: 1 });
    recorder.onUsage({ promptTokens: 1, completionTokens: 1 });
    await flush();

    expect(rows).toHaveLength(2);
    expect(rows[0].turnId).not.toBe(rows[1].turnId);
  });
});
