import { ExecutionBudgetSupervisor } from '../../../../src/domain/execution/kernel/ExecutionBudgetSupervisor.js';
import type { ExecutionBudgetSpec } from '../../../../src/domain/execution/budget/ExecutionBudgetSpec.js';
import type { PhysicalActivityEvidence } from '../../../../src/domain/execution/budget/PhysicalActivityProbe.js';
import { createActivityEvidence, recordOutputChunk } from '../../../../src/domain/execution/budget/PhysicalActivityProbe.js';

const T0 = 1_780_000_000_000;
const IDLE = 5_000;

function makeSupervisor(specOverride: Partial<ExecutionBudgetSpec> = {}) {
  let now = T0;
  const spec: ExecutionBudgetSpec = { idleTimeoutMs: IDLE, ...specOverride };
  const supervisor = new ExecutionBudgetSupervisor({ now: () => now });
  return {
    supervisor,
    spec,
    tick: (ms: number) => {
      now += ms;
    },
  };
}

/** Evidence with one recent output chunk at the given epoch. */
function evidenceWithOutput(at: number, bytes = 512): PhysicalActivityEvidence {
  return recordOutputChunk(createActivityEvidence(), bytes, at);
}

describe('ExecutionBudgetSupervisor (P7.b revised — activity-driven, zero LLM)', () => {
  it('lets an ACTIVE process run for an indeterminate time — no wall-clock cap unless opted in', () => {
    const { supervisor, tick } = makeSupervisor();
    supervisor.openSession({ executionId: 'exec-long', agentId: 'demo-agent', spec: { idleTimeoutMs: IDLE } });

    // Hours of virtual runtime: every idle window ends with fresh output —
    // the process is physically alive, so the supervisor keeps saying continue.
    for (let cycle = 0; cycle < 200; cycle += 1) {
      tick(IDLE - 1_000);
      const verdict = supervisor.evaluate(
        'exec-long',
        evidenceWithOutput(T0 + (cycle + 1) * (IDLE - 1_000)),
      );
      expect(verdict.action).toBe('continue');
    }
  });

  it('stall-kills a SILENT process beyond the idle budget (zombie detection)', () => {
    const { supervisor, tick } = makeSupervisor();
    supervisor.openSession({ executionId: 'exec-zombie', agentId: 'demo-agent', spec: { idleTimeoutMs: IDLE } });

    tick(IDLE + 1);
    const verdict = supervisor.evaluate('exec-zombie', createActivityEvidence());

    expect(verdict.action).toBe('stall-kill');
    expect(verdict.reason).toContain('idle budget');
  });

  it('stops only at the OPT-IN wall-clock ceiling, and reads it as user policy — not a stall', () => {
    const { supervisor, tick } = makeSupervisor({ maxWallClockMs: 10_000 });
    supervisor.openSession({ executionId: 'exec-ci', agentId: 'demo-agent', spec: { idleTimeoutMs: IDLE, maxWallClockMs: 10_000 } });

    tick(10_001);
    const verdict = supervisor.evaluate('exec-ci', evidenceWithOutput(T0 + 10_001));

    expect(verdict.action).toBe('wall-clock-stop');
    expect(verdict.reason).toContain('user policy, not a stall');
  });

  it('routes the user cancellation through the cancel port (idempotent)', () => {
    const { supervisor } = makeSupervisor();
    supervisor.openSession({ executionId: 'exec-cancel', agentId: 'demo-agent', spec: { idleTimeoutMs: IDLE } });

    expect(supervisor.cancel({ executionId: 'exec-cancel', reason: 'user pressed stop' })).toBe(true);
    expect(supervisor.cancel({ executionId: 'exec-cancel', reason: 'again' })).toBe(false);

    const verdict = supervisor.evaluate('exec-cancel', evidenceWithOutput(T0 + 1_000));
    expect(verdict.action).toBe('cancelled');
    expect(verdict.reason).toContain('user pressed stop');
  });

  it('fails closed on unknown executions and duplicate opens', () => {
    const { supervisor } = makeSupervisor();
    supervisor.openSession({ executionId: 'exec-dup', agentId: 'demo-agent', spec: { idleTimeoutMs: IDLE } });

    expect(() => supervisor.evaluate('exec-ghost', createActivityEvidence())).toThrow('unknown execution');
    expect(() =>
      supervisor.openSession({ executionId: 'exec-dup', agentId: 'demo-agent', spec: { idleTimeoutMs: IDLE } }),
    ).toThrow('already supervised');
    expect(supervisor.cancel({ executionId: 'exec-ghost', reason: 'x' })).toBe(false);
  });

  it('exposes the session facts and lifecycle seams', () => {
    const { supervisor } = makeSupervisor();
    supervisor.openSession({ executionId: 'exec-seam', agentId: 'demo-agent', spec: { idleTimeoutMs: IDLE } });

    const session = supervisor.sessionOf('exec-seam');
    expect(session?.agentId).toBe('demo-agent');
    expect(session?.spec.idleTimeoutMs).toBe(IDLE);
    expect(supervisor.listExecutions()).toEqual(['exec-seam']);

    expect(supervisor.closeSession('exec-seam')).toBe(true);
    expect(supervisor.sessionOf('exec-seam')).toBeNull();
    expect(supervisor.listExecutions()).toEqual([]);
  });
});
