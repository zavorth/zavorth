import { afterEach, describe, expect, it } from 'vitest';
import {
  getSharedZavorthPluginKernel,
  ZavorthPluginKernel,
} from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.ts';
import { registerCoreRuntimeServicesOnKernel } from '../../../src/domain/ecosystem/plugins/ZavorthKernelBuiltinBridges.ts';
import { ZavorthForgeTool } from '../../../src/domain/ecosystem/tools/ZavorthForgeTool.ts';

describe('Phase 2 — ZavorthPluginKernel (Reversible Fibers, Reactive Inject & Capabilities)', () => {
  afterEach(() => {
    getSharedZavorthPluginKernel().reset();
  });

  it('parks plugins until injected services arrive, cascades teardown on unload, and re-activates', () => {
    const kernel = new ZavorthPluginKernel();
    const lifecycleLog: string[] = [];

    // Consumer registers BEFORE provider -> starts parked
    kernel.register({
      id: 'analytics.consumer',
      inject: ['metrics.bus'],
      apply: (ctx) => {
        const bus = ctx.getService<{ readonly tag: string }>('metrics.bus');
        lifecycleLog.push(`consumer:start:${bus?.tag}`);
        ctx.effect(() => {
          lifecycleLog.push('consumer:dispose');
        });
      },
    });

    expect(kernel.snapshot().plugins.find((p) => p.id === 'analytics.consumer')?.state).toBe('parked');
    expect(lifecycleLog).toEqual([]);

    // Provider registers -> consumer wakes automatically
    kernel.register({
      id: 'metrics.provider',
      permissions: ['service.provide'],
      apply: (ctx) => {
        ctx.provide('metrics.bus', { tag: 'v1' });
      },
    });

    expect(kernel.snapshot().activeCount).toBe(2);
    expect(lifecycleLog).toEqual(['consumer:start:v1']);

    // Provider disables -> consumer cascades back to parked and runs disposer
    kernel.disable('metrics.provider');
    expect(kernel.snapshot().plugins.find((p) => p.id === 'analytics.consumer')?.state).toBe('parked');
    expect(lifecycleLog).toEqual(['consumer:start:v1', 'consumer:dispose']);

    // Provider re-enables -> consumer automatically re-activates
    kernel.enable('metrics.provider');
    expect(kernel.snapshot().activeCount).toBe(2);
    expect(lifecycleLog).toEqual(['consumer:start:v1', 'consumer:dispose', 'consumer:start:v1']);
  });

  it('unwinds effects in LIFO order on reload and leaves zero leaked event listeners', () => {
    const kernel = new ZavorthPluginKernel();
    const order: string[] = [];
    const received: string[] = [];

    kernel.register({
      id: 'emitter',
      permissions: ['event.emit'],
      apply: (ctx) => {
        ctx.effect(() => order.push('emitter-cleanup'));
        ctx.on<string>('ping', (msg) => received.push(`v1:${msg}`));
        ctx.effect(() => order.push('first'));
        ctx.effect(() => order.push('second'));
        ctx.emit('ping', 'hello');
      },
    });

    expect(received).toEqual(['v1:hello']);

    kernel.reload('emitter', {
      id: 'emitter',
      permissions: ['event.emit'],
      apply: (ctx) => {
        ctx.on<string>('ping', (msg) => received.push(`v2:${msg}`));
        ctx.emit('ping', 'again');
      },
    });

    // LIFO order on previous fiber disposers
    expect(order).toEqual(['second', 'first', 'emitter-cleanup']);
    // Old v1 listener was cleanly removed; only v2 received 'again'
    expect(received).toEqual(['v1:hello', 'v2:again']);
  });

  it('enforces capability grants fail-closed when a plugin lacks required permissions', () => {
    const kernel = new ZavorthPluginKernel();
    kernel.register({
      id: 'unprivileged-plugin',
      permissions: [],
      apply: (ctx) => {
        ctx.provide('forbidden.service', {});
      },
    });

    const entry = kernel.snapshot().plugins.find((p) => p.id === 'unprivileged-plugin');
    expect(entry?.state).toBe('failed');
    expect(entry?.lastError).toContain('service.provide');
    expect(kernel.getService('forbidden.service')).toBeUndefined();
  });

  it('exposes live kernel services and snapshot through ZavorthForgeTool inspect', async () => {
    registerCoreRuntimeServicesOnKernel();
    const tool = new ZavorthForgeTool();
    const inspect = JSON.parse(await tool.execute({ action: 'inspect' })) as {
      ok: boolean;
      pluginKernel: { availableServices: string[]; activeCount: number };
    };

    expect(inspect.ok).toBe(true);
    expect(inspect.pluginKernel.activeCount).toBeGreaterThanOrEqual(1);
    expect(inspect.pluginKernel.availableServices).toContain('channels.registry');
    expect(inspect.pluginKernel.availableServices).toContain('notifications.push');
  });
});
