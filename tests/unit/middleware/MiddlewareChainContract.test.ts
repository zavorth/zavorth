import { createMiddlewareBudget, freezeMiddlewareEvent, remainingBudgetMs, MiddlewareContext, MiddlewareEvent, MiddlewareHandler, MiddlewareResult } from '../../../src/domain/ecosystem/application/contracts/ZavorthMiddlewareChainContract.js';

const baseBudget = createMiddlewareBudget(5_000);
const baseContext: MiddlewareContext = {
  sessionId: 'session-1',
  userId: 'user-1',
  tier: 'core',
  budget: baseBudget,
};

function compose(
  handlers: Array<{ handler: MiddlewareHandler<unknown>; ctx: MiddlewareContext }>,
): (event: MiddlewareEvent<unknown>) => Promise<MiddlewareResult> {
  return async (event) => {
    let index = 0;
    const runNext = async (e: MiddlewareEvent<unknown>): Promise<MiddlewareResult> => {
      const entry = handlers[index++];
      if (!entry) return { kind: 'continue', value: e.payload };
      try {
        return await entry.handler(e, entry.ctx, runNext);
      } catch (err) {
        return {
          kind: 'error',
          reason: err instanceof Error ? err.message : 'unhandled error',
        };
      }
    };
    return runNext(event);
  };
}

describe('MiddlewareChainContract utilities', () => {
  it('createMiddlewareBudget sets an absolute deadline in the future', () => {
    const budget = createMiddlewareBudget(1_000);
    expect(budget.totalMs).toBe(1_000);
    expect(budget.deadlineMs - budget.startedAtMs).toBe(1_000);
    expect(budget.deadlineMs).toBeGreaterThan(Date.now());
  });

  it('remainingBudgetMs recalculates dynamically and never goes negative', async () => {
    const budget = createMiddlewareBudget(50);
    const before = remainingBudgetMs(budget);
    expect(before).toBeGreaterThan(0);
    await new Promise((resolve) => setTimeout(resolve, 80));
    const after = remainingBudgetMs(budget);
    expect(after).toBe(0);
  });

  it('freezeMiddlewareEvent prevents nested payload mutation', () => {
    const payload = freezeMiddlewareEvent({ a: { b: 1 }, list: [{ x: 2 }] });
    expect(Object.isFrozen(payload)).toBe(true);
    expect(Object.isFrozen(payload.a)).toBe(true);
    expect(Object.isFrozen(payload.list)).toBe(true);
    expect(Object.isFrozen(payload.list[0])).toBe(true);
    expect(() => {
      (payload.a as { b: number }).b = 99;
    }).toThrow(TypeError);
  });
});

describe('MiddlewareChainContract composition contract', () => {
  it('happy path: each handler calls next and data flows forward', async () => {
    const handler1: MiddlewareHandler<unknown> = async (_event, _ctx, next) =>
      next({ stage: 'pre_tool_call', payload: { command: 'ls' } });
    const handler2: MiddlewareHandler<unknown> = async (event, _ctx, next) => {
      const copy = structuredClone(event.payload as Record<string, unknown>);
      copy.audited = true;
      return next({ ...event, payload: copy });
    };
    const chain = compose([
      { handler: handler1, ctx: baseContext },
      { handler: handler2, ctx: baseContext },
    ]);
    const result = await chain({ stage: 'pre_tool_call', payload: {} });
    expect(result.kind).toBe('continue');
    expect((result as { value?: unknown }).value).toMatchObject({ command: 'ls', audited: true });
  });

  it('deny: a handler can stop the chain without calling next', async () => {
    const security: MiddlewareHandler<unknown> = async () => ({
      kind: 'deny',
      reason: 'destructive command blocked',
    });
    const userHandler: MiddlewareHandler<unknown> = async (_event, _ctx, next) =>
      next({ stage: 'pre_tool_call', payload: {} });
    const chain = compose([
      { handler: security, ctx: baseContext },
      { handler: userHandler, ctx: baseContext },
    ]);
    const result = await chain({ stage: 'pre_tool_call', payload: {} });
    expect(result.kind).toBe('deny');
    expect((result as { reason: string }).reason).toBe('destructive command blocked');
  });

  it('budget/timeout: a handler exceeding the budget produces a timeout result', async () => {
    const budget = createMiddlewareBudget(60);
    const slow: MiddlewareHandler<unknown> = async (_event, ctx) => {
      await new Promise((resolve) => setTimeout(resolve, 80));
      return remainingBudgetMs(ctx.budget) === 0
        ? { kind: 'timeout', reason: 'budget exhausted' }
        : { kind: 'continue' };
    };
    const ctx = { ...baseContext, tier: 'plugin' as const, budget };
    const chain = compose([{ handler: slow, ctx }]);
    const result = await chain({ stage: 'pre_tool_call', payload: {} });
    expect(result.kind).toBe('timeout');
  });

  it('immutability: a handler cannot corrupt the shared payload for downstream handlers', async () => {
    const shared = { command: 'ls' };
    const frozen = freezeMiddlewareEvent(shared);
    let threw = false;
    const mutator: MiddlewareHandler<unknown> = async (event, _ctx, next) => {
      try {
        (event.payload as Record<string, unknown>).command = 'rm -rf /';
      } catch {
        threw = true;
      }
      return next(event);
    };
    const observer: MiddlewareHandler<unknown> = async (event, _ctx, next) => {
      expect((event.payload as Record<string, unknown>).command).toBe('ls');
      return next(event);
    };
    const chain = compose([
      { handler: mutator, ctx: baseContext },
      { handler: observer, ctx: baseContext },
    ]);
    const result = await chain({ stage: 'pre_tool_call', payload: frozen });
    expect(threw).toBe(true);
    expect(result.kind).toBe('continue');
  });
});
