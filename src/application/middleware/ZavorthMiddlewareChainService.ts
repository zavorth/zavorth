import {
  MiddlewareChainPort,
  MiddlewareContext,
  MiddlewareEvent,
  MiddlewareHandler,
  MiddlewareResult,
  MiddlewareTier,
  remainingBudgetMs,
} from '../../contracts/middleware/ZavorthMiddlewareChainContract.js';

const TIER_ORDER: Record<MiddlewareTier, number> = {
  security: 0,
  admin: 1,
  plugin: 2,
  core: 3,
};

type RegisteredHandler<T = unknown> = {
  handlerName: string;
  tier: MiddlewareTier;
  handler: MiddlewareHandler<T>;
  registrationIndex: number;
};

export class ZavorthMiddlewareChainService implements MiddlewareChainPort {
  private readonly handlers: RegisteredHandler[] = [];
  private registrationCounter = 0;

  register<T = unknown>(input: {
    handlerName: string;
    tier: MiddlewareTier;
    handler: MiddlewareHandler<T>;
  }): void {
    this.handlers.push({
      handlerName: input.handlerName,
      tier: input.tier,
      handler: input.handler as MiddlewareHandler,
      registrationIndex: this.registrationCounter++,
    });
    this.handlers.sort((a, b) => {
      const tierDiff = TIER_ORDER[a.tier] - TIER_ORDER[b.tier];
      return tierDiff !== 0 ? tierDiff : a.registrationIndex - b.registrationIndex;
    });
  }

  async execute<T = unknown>(
    event: MiddlewareEvent<T>,
    ctx: MiddlewareContext,
  ): Promise<MiddlewareResult> {
    return this.runFromIndex(0, event, ctx);
  }

  private async runFromIndex<T>(
    startIndex: number,
    event: MiddlewareEvent<T>,
    ctx: MiddlewareContext,
  ): Promise<MiddlewareResult> {
    if (this.handlers.length === 0 || startIndex >= this.handlers.length) {
      return { kind: 'continue', value: event.payload };
    }

    const registered = this.handlers[startIndex];
    const remaining = remainingBudgetMs(ctx.budget);
    if (remaining <= 0) {
      return {
        kind: 'timeout',
        reason: `Budget exhausted before handler ${registered.handlerName}`,
      };
    }

    const hopCtx: MiddlewareContext = { ...ctx, tier: registered.tier };

    const continuation: (modifiedEvent: MiddlewareEvent<T>) => Promise<MiddlewareResult> =
      async (modifiedEvent) => this.runFromIndex(startIndex + 1, modifiedEvent, ctx);

    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    const timeoutPromise = new Promise<MiddlewareResult>((resolve) => {
      timeoutHandle = setTimeout(() => {
        resolve({
          kind: 'timeout',
          reason: `Handler ${registered.handlerName} exceeded budget`,
        });
      }, remaining);
    });

    try {
      const handlerPromise = (registered.handler as MiddlewareHandler<T>)(
        event,
        hopCtx,
        continuation,
      );
      const result = await Promise.race([handlerPromise, timeoutPromise]);
      if (timeoutHandle !== null) clearTimeout(timeoutHandle);
      return result;
    } catch (err) {
      if (timeoutHandle !== null) clearTimeout(timeoutHandle);
      const message = err instanceof Error ? err.message : String(err);
      if (registered.tier === 'security') {
        return {
          kind: 'deny',
          reason: `Security guard failure (fail-closed) in ${registered.handlerName}: ${message}`,
        };
      }
      return {
        kind: 'deny',
        reason: `Unhandled exception in ${registered.handlerName}: ${message}`,
      };
    }
  }
}
