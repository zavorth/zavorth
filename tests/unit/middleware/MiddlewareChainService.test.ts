import { createMiddlewareBudget, freezeMiddlewareEvent, MiddlewareContext, MiddlewareHandler } from '../../../src/domain/ecosystem/application/contracts/ZavorthMiddlewareChainContract.js';
import { ZavorthMiddlewareChainService } from '../../../src/application/middleware/ZavorthMiddlewareChainService.js';

const buildContext = (totalMs = 5_000): MiddlewareContext => ({
  sessionId: 'session-1',
  userId: 'user-1',
  tier: 'core',
  budget: createMiddlewareBudget(totalMs),
});

describe('ZavorthMiddlewareChainService', () => {
  it('runs handlers in strict tier order security -> admin -> plugin -> core, FIFO within a tier', async () => {
    const service = new ZavorthMiddlewareChainService();
    const order: string[] = [];

    const makeHandler = (name: string): MiddlewareHandler<unknown> =>
      async (_event, ctx, next) => {
        order.push(`${ctx.tier}:${name}`);
        return next(_event);
      };

    service.register({ handlerName: 'plugin-second', tier: 'plugin', handler: makeHandler('plugin-second') });
    service.register({ handlerName: 'core-a', tier: 'core', handler: makeHandler('core-a') });
    service.register({ handlerName: 'security-a', tier: 'security', handler: makeHandler('security-a') });
    service.register({ handlerName: 'admin-a', tier: 'admin', handler: makeHandler('admin-a') });
    service.register({ handlerName: 'security-b', tier: 'security', handler: makeHandler('security-b') });
    service.register({ handlerName: 'plugin-first', tier: 'plugin', handler: makeHandler('plugin-first') });
    service.register({ handlerName: 'admin-b', tier: 'admin', handler: makeHandler('admin-b') });

    await service.execute({ stage: 'pre_tool_call', payload: {} }, buildContext());
    expect(order).toEqual([
      'security:security-a',
      'security:security-b',
      'admin:admin-a',
      'admin:admin-b',
      'plugin:plugin-second',
      'plugin:plugin-first',
      'core:core-a',
    ]);
  });

  it('short-circuits immediately when any handler denies', async () => {
    const service = new ZavorthMiddlewareChainService();
    const called: string[] = [];

    service.register({
      handlerName: 'security-deny',
      tier: 'security',
      handler: async () => {
        called.push('security-deny');
        return { kind: 'deny', reason: 'blocked' };
      },
    });
    service.register({
      handlerName: 'user-plugin',
      tier: 'plugin',
      handler: async (event, _ctx, next) => {
        called.push('user-plugin');
        return next(event);
      },
    });

    const result = await service.execute({ stage: 'pre_tool_call', payload: {} }, buildContext());
    expect(result.kind).toBe('deny');
    expect(called).toEqual(['security-deny']);
  });

  it('returns timeout when a handler never resolves (Promise.race)', async () => {
    const service = new ZavorthMiddlewareChainService();
    service.register({
      handlerName: 'hung-plugin',
      tier: 'plugin',
      handler: () => new Promise(() => {}),
    });

    const result = await service.execute(
      { stage: 'pre_tool_call', payload: {} },
      buildContext(80),
    );
    expect(result.kind).toBe('timeout');
    expect((result as { reason: string }).reason).toContain('hung-plugin');
  });

  it('isolates a plugin exception as deny without crashing (never derruba o processo)', async () => {
    const service = new ZavorthMiddlewareChainService();
    service.register({
      handlerName: 'exploding-plugin',
      tier: 'plugin',
      handler: async () => {
        throw new Error('boom');
      },
    });

    const result = await service.execute({ stage: 'pre_tool_call', payload: {} }, buildContext());
    expect(result.kind).toBe('deny');
    expect((result as { reason: string }).reason).toContain('exploding-plugin');
    expect((result as { reason: string }).reason).toContain('boom');
  });

  it('fail-closes a security guard exception as deny (fail-safe defaults)', async () => {
    const service = new ZavorthMiddlewareChainService();
    service.register({
      handlerName: 'broken-sec-guard',
      tier: 'security',
      handler: async () => {
        throw new Error('guard crashed');
      },
    });

    const result = await service.execute({ stage: 'pre_tool_call', payload: {} }, buildContext());
    expect(result.kind).toBe('deny');
    expect((result as { reason: string }).reason).toContain('fail-closed');
  });

  it('passes data cleanly through next(modifiedPayload) to the final continue result', async () => {
    const service = new ZavorthMiddlewareChainService();

    service.register({
      handlerName: 'stamp',
      tier: 'core',
      handler: async (event, _ctx, next) => {
        const copy = { ...(event.payload as Record<string, unknown>), audited: true };
        return next({ ...event, payload: copy });
      },
    });

    const result = await service.execute(
      { stage: 'pre_tool_call', payload: freezeMiddlewareEvent({ command: 'ls' }) },
      buildContext(),
    );
    expect(result.kind).toBe('continue');
    expect((result as { value?: unknown }).value).toMatchObject({ command: 'ls', audited: true });
  });

  it('returns continue with the payload when the chain is empty', async () => {
    const service = new ZavorthMiddlewareChainService();
    const result = await service.execute(
      { stage: 'pre_tool_call', payload: { command: 'ls' } },
      buildContext(),
    );
    expect(result.kind).toBe('continue');
    expect((result as { value?: unknown }).value).toMatchObject({ command: 'ls' });
  });

  it('returns the payload when a plugin emits a timeout result instead of throwing', async () => {
    const service = new ZavorthMiddlewareChainService();
    service.register({
      handlerName: 'slow-plugin',
      tier: 'plugin',
      handler: async (_event, _ctx, next) => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        return next(_event);
      },
    });

    const result = await service.execute(
      { stage: 'pre_tool_call', payload: { command: 'ls' } },
      buildContext(10),
    );
    expect(result.kind).toBe('timeout');
  });
});
