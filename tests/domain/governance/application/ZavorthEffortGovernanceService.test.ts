import {
  decideReasoningEffort,
  reasoningEffortRank,
  ZavorthEffortGovernanceService,
} from '../../../../src/domain/governance/application/ZavorthEffortGovernanceService.js';
import type { ProofEvent } from '../../../../src/contracts/proof/ProofLedgerContract.js';

function createLedgerSpy() {
  const appended: ProofEvent[] = [];
  return {
    appended,
    ledger: {
      append: jest.fn((event: ProofEvent) => {
        appended.push(event);
        return event;
      }),
    },
  };
}

describe('decideReasoningEffort (the law)', () => {
  it('passes a pick through untouched when no cap is set', () => {
    expect(decideReasoningEffort('high', { cap: '' })).toEqual({
      applied: 'high',
      cap: '',
      reason: 'as-requested',
      requested: 'high',
    });
  });

  it('clamps a level above the cap down to it', () => {
    expect(decideReasoningEffort('ultra', { cap: 'medium' })).toEqual({
      applied: 'medium',
      cap: 'medium',
      reason: 'capped',
      requested: 'ultra',
    });
  });

  it('falls back to the default for unrecognized values', () => {
    expect(decideReasoningEffort('bogus', { cap: '', defaultEffort: 'low' })).toEqual({
      applied: 'low',
      cap: '',
      reason: 'fallback',
      requested: 'bogus',
    });
  });

  it('never forces thinking on: `none` ignores any cap', () => {
    expect(decideReasoningEffort('none', { cap: 'minimal' })).toMatchObject({
      applied: 'none',
      reason: 'as-requested',
    });
  });

  it('treats an empty request as inheriting the default, not a violation', () => {
    expect(decideReasoningEffort('', { cap: 'high', defaultEffort: 'minimal' })).toMatchObject({
      applied: 'minimal',
      reason: 'as-requested',
    });
  });

  it('ignores a cap that is not on the ladder', () => {
    expect(decideReasoningEffort('ultra', { cap: 'bogus' })).toMatchObject({
      applied: 'ultra',
      reason: 'as-requested',
    });
  });

  it('ranks runtime-scale aliases on the same ladder and clamps them too', () => {
    expect(reasoningEffortRank('standard')).toBe(3);
    expect(reasoningEffortRank('ultra-code')).toBe(7);
    expect(reasoningEffortRank('light')).toBe(2);
    expect(reasoningEffortRank('none')).toBe(0);
    expect(reasoningEffortRank('bogus')).toBe(-1);

    expect(decideReasoningEffort('ultra-code', { cap: 'high' })).toMatchObject({
      applied: 'high',
      reason: 'capped',
    });
    expect(decideReasoningEffort('standard', { cap: 'high' })).toMatchObject({
      applied: 'standard',
      reason: 'as-requested',
    });
  });
});

describe('ZavorthEffortGovernanceService', () => {
  it('clamps via the injected cap reader and records one receipt per run verdict', () => {
    const { appended, ledger } = createLedgerSpy();
    const service = new ZavorthEffortGovernanceService({ ledger, readCap: () => 'medium' });

    const first = service.governUserEffortLevel('ultra', { runId: 'run-1' });
    expect(first).toMatchObject({ applied: 'medium', reason: 'capped' });

    // Same verdict on a later request of the same run: no duplicate receipt.
    service.governUserEffortLevel('ultra', { runId: 'run-1' });
    service.governUserEffortLevel('ultra', { runId: 'run-1' });

    expect(ledger.append).toHaveBeenCalledTimes(1);
    expect(appended[0]).toMatchObject({
      kind: 'runtime',
      runId: 'run-1',
      source: 'effort-governance',
      metadata: { requested: 'ultra', applied: 'medium', reason: 'capped', cap: 'medium' },
    });
  });

  it('records a new receipt when the verdict changes within the same run', () => {
    const { appended, ledger } = createLedgerSpy();
    const service = new ZavorthEffortGovernanceService({ ledger, readCap: () => 'medium' });

    service.governUserEffortLevel('ultra', { runId: 'run-1' });
    service.governUserEffortLevel('bogus', { runId: 'run-1' });

    expect(appended).toHaveLength(2);
    expect(appended[1]).toMatchObject({
      metadata: { requested: 'bogus', applied: 'medium', reason: 'fallback' },
    });
  });

  it('stays silent for as-requested verdicts', () => {
    const { appended, ledger } = createLedgerSpy();
    const service = new ZavorthEffortGovernanceService({ ledger, readCap: () => 'medium' });

    service.governUserEffortLevel('low', { runId: 'run-1' });

    expect(appended).toHaveLength(0);
  });

  it('survives a failing ledger append', () => {
    const service = new ZavorthEffortGovernanceService({
      ledger: {
        append: () => {
          throw new Error('disk full');
        },
      },
      readCap: () => 'medium',
    });

    expect(service.governUserEffortLevel('ultra', { runId: 'run-1' })).toMatchObject({
      applied: 'medium',
      reason: 'capped',
    });
  });

  it('caches the cap read within the TTL and re-reads after it', () => {
    let reads = 0;
    let now = 1_000_000;
    const service = new ZavorthEffortGovernanceService({
      ledger: null,
      readCap: () => {
        reads += 1;
        return 'high';
      },
      now: () => now,
    });

    service.governUserEffortLevel('ultra', { runId: 'run-1' });
    service.governUserEffortLevel('ultra', { runId: 'run-2' });
    expect(reads).toBe(1);

    now += 11_000;
    service.governUserEffortLevel('ultra', { runId: 'run-3' });
    expect(reads).toBe(2);
  });

  it('does not record receipts without a run id', () => {
    const { appended, ledger } = createLedgerSpy();
    const service = new ZavorthEffortGovernanceService({ ledger, readCap: () => 'medium' });

    service.governUserEffortLevel('ultra', { runId: null });

    expect(appended).toHaveLength(0);
  });
});
