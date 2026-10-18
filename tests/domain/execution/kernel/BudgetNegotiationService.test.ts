import {
  BudgetNegotiationService,
} from '../../../../src/domain/execution/kernel/BudgetNegotiationService.js';
import { effectiveGrantStatus, revokeGrant } from '../../../../src/domain/governance/grants/GrantKernel.js';
import type { ExecutionBudgetSpec } from '../../../../src/domain/execution/budget/ExecutionBudgetSpec.js';

const T0 = Date.parse('2026-06-01T12:00:00.000Z');

function makeService() {
  let nowMs = T0;
  const service = new BudgetNegotiationService({ now: () => new Date(nowMs) });
  return {
    service,
    advance: (ms: number) => {
      nowMs += ms;
    },
    nowMs: () => nowMs,
  };
}

function spec(overrides: Partial<ExecutionBudgetSpec> = {}): ExecutionBudgetSpec {
  return { timeoutMs: 120_000, maxExtensions: 2, extensionStepMs: 30_000, ...overrides };
}

describe('BudgetNegotiationService (P7.b.1 — integers decide, never sentiment)', () => {
  it('opens a budgeted execution as a governed grant with the kernel mirror of the cap', () => {
    const { service } = makeService();
    const session = service.openBudgetSession({
      executionId: 'exec-1',
      agentId: 'demo-agent',
      spec: spec(),
    });

    expect(session.executionId).toBe('exec-1');
    expect(session.grant.domain).toBe('external-agents');
    expect(session.grant.capability).toBe('budget:exec-1');
    expect(session.grant.grantId).toBe('budget-exec-1');
    expect(session.grant.budget.currency).toBe('OPS');
    expect(session.grant.budget.limitAmount).toBe(Number.POSITIVE_INFINITY);
    expect(session.grant.budget.maxOperations).toBe(2);
    expect(session.openedAt).toBe(new Date(T0).toISOString());
    expect(service.effectiveWallClockMs(session)).toBe(120_000);
    expect(service.canRequestExtension(session)).toBe(true);
  });

  it('PROOF OF THE MATHEMATICAL CAP: saturating maxExtensions fail-closes the third request', () => {
    const { service, nowMs } = makeService();
    let session = service.openBudgetSession({ executionId: 'exec-cap', agentId: 'demo-agent', spec: spec() });

    const first = service.requestExtension(session);
    expect(first.receipt.status).toBe('granted');
    expect(first.receipt.extensionNumber).toBe(1);
    expect(first.receipt.remainingExtensions).toBe(1);
    expect(first.receipt.grantedMs).toBe(30_000);
    expect(first.receipt.reason).toContain('extension 1 of 2 granted');
    session = first.session;
    expect(service.effectiveWallClockMs(session)).toBe(150_000);

    const second = service.requestExtension(session);
    expect(second.receipt.status).toBe('granted');
    expect(second.receipt.extensionNumber).toBe(2);
    expect(second.receipt.remainingExtensions).toBe(0);
    session = second.session;
    expect(service.effectiveWallClockMs(session)).toBe(180_000);

    // The kernel itself flipped the grant to 'exhausted' — integers decided.
    // (Pass the fixture clock: the kernel defaults to the real wall clock.)
    expect(effectiveGrantStatus(session.grant, new Date(nowMs()))).toBe('exhausted');
    expect(service.canRequestExtension(session)).toBe(false);

    const third = service.requestExtension(session);
    expect(third.receipt.status).toBe('denied');
    expect(third.receipt.grantedMs).toBe(0);
    // The KERNEL's authoritative verdict — the grant itself exhausted at
    // maxOperations — is the strongest proof of the mathematical cap.
    expect(third.receipt.reason).toContain('budget grant is exhausted; fail-closed');
    expect(third.receipt.remainingExtensions).toBe(0);
    expect(third.session).toBe(session);
    expect(service.effectiveWallClockMs(third.session)).toBe(180_000);
  });

  it('maxExtensions=0 denies every step-up at the policy layer without touching the kernel', () => {
    const { service } = makeService();
    const session = service.openBudgetSession({
      executionId: 'exec-zero',
      agentId: 'demo-agent',
      spec: spec({ maxExtensions: 0 }),
    });

    // No maxOperations on the grant: the kernel never exhausts — the
    // service-level policy cap IS the armor for the strictest budget.
    expect(session.grant.budget.maxOperations).toBeUndefined();
    expect(service.canRequestExtension(session)).toBe(false);

    const outcome = service.requestExtension(session);
    expect(outcome.receipt.status).toBe('denied');
    expect(outcome.receipt.reason).toContain('no extensions allowed by the budget policy (maxExtensions=0)');
    expect(outcome.session).toBe(session);
  });

  it('denies extensions when the grant expired (clock beyond ttl)', () => {
    const { service, advance } = makeService();
    const session = service.openBudgetSession({
      executionId: 'exec-exp',
      agentId: 'demo-agent',
      spec: spec(),
    });

    advance(240_001);
    expect(service.canRequestExtension(session)).toBe(false);
    const outcome = service.requestExtension(session);
    expect(outcome.receipt.status).toBe('denied');
    expect(outcome.receipt.reason).toContain('budget grant is expired; fail-closed');
  });

  it('denies extensions on a revoked grant', () => {
    const { service } = makeService();
    const session = service.openBudgetSession({
      executionId: 'exec-rev',
      agentId: 'demo-agent',
      spec: spec(),
    });
    const revokedSession = { ...session, grant: revokeGrant(session.grant, 'operator revoked the mandate') };

    const outcome = service.requestExtension(revokedSession);
    expect(outcome.receipt.status).toBe('denied');
    expect(outcome.receipt.reason).toContain('budget grant is revoked; fail-closed');
  });

  it('produces durable one-sentence receipts with deterministic ids and timestamps', () => {
    const { service } = makeService();
    let session = service.openBudgetSession({ executionId: 'exec-receipt', agentId: 'demo-agent', spec: spec() });

    const first = service.requestExtension(session);
    expect(first.receipt.receiptId).toBe('budget-ext-exec-receipt-1');
    expect(first.receipt.grantedAt).toBe(new Date(T0).toISOString());
    expect(first.receipt.status).toBe('granted');

    session = first.session;
    const deniedLater = service.requestExtension({
      ...session,
      grant: revokeGrant(session.grant, 'test revocation'),
    });
    expect(deniedLater.receipt.status).toBe('denied');
    // One-sentence receipts: single line, never empty.
    expect(deniedLater.receipt.reason.length).toBeGreaterThan(0);
    expect(deniedLater.receipt.reason).not.toMatch(/\n/);
  });

  it('computes the effective wall clock as timeout plus every granted step', () => {
    const { service } = makeService();
    let session = service.openBudgetSession({
      executionId: 'exec-clock',
      agentId: 'demo-agent',
      spec: spec({ timeoutMs: 10_000, extensionStepMs: 5_000, maxExtensions: 3 }),
    });
    expect(service.effectiveWallClockMs(session)).toBe(10_000);

    session = service.requestExtension(session).session;
    expect(service.effectiveWallClockMs(session)).toBe(15_000);
    session = service.requestExtension(session).session;
    expect(service.effectiveWallClockMs(session)).toBe(20_000);
  });

  it('fails closed on hostile opens: smuggled specs and missing identities throw', () => {
    const { service } = makeService();
    expect(() =>
      service.openBudgetSession({
        executionId: 'exec-bad',
        agentId: 'demo-agent',
        spec: { timeoutMs: Number.POSITIVE_INFINITY, maxExtensions: 2, extensionStepMs: 1 } as unknown as ExecutionBudgetSpec,
      }),
    ).toThrow('invalid ExecutionBudgetSpec; fail-closed');
    expect(() =>
      service.openBudgetSession({ executionId: '  ', agentId: 'demo-agent', spec: spec() }),
    ).toThrow('fail-closed');
    expect(() =>
      service.openBudgetSession({ executionId: 'exec-x', agentId: '', spec: spec() }),
    ).toThrow('fail-closed');
  });
});
