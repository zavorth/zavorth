import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ServiceRegistry } from '../../../src/bootstrap/ServiceRegistry.ts';
import { ServiceTokens } from '../../../src/bootstrap/ServiceTokens.ts';
import {
  ZavorthPluginKernel,
  getSharedZavorthPluginKernel,
} from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';
import { executeBackendPluginInWorkerSandbox } from '../../../src/domain/ecosystem/plugins/IsolatedBackendPluginSandbox.js';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-onda1-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  ServiceRegistry.resetForTests();
  getSharedZavorthPluginKernel().reset();
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Onda 1: ServiceRegistry <-> ZavorthPluginKernel Mirror & Worker Bidirectional RPC', () => {
  it('mirrors ServiceRegistry registrations and disposables into ZavorthPluginKernel and honors kernel disable/enable', () => {
    const token = ServiceTokens.SecurityAuditLogger;
    const fakeLogger = { log: vi.fn() } as never;
    const onDispose = vi.fn();

    ServiceRegistry.registerDisposable(token, fakeLogger, onDispose);

    const kernel = getSharedZavorthPluginKernel();
    const pluginId = `zavorth.service.${token.description}`;
    const serviceKey = `service.${token.description}`;

    expect(kernel.getPluginState(pluginId)).toBe('active');
    expect(kernel.getService(serviceKey)).toBe(fakeLogger);
    expect(ServiceRegistry.has(token)).toBe(true);
    expect(ServiceRegistry.get(token)).toBe(fakeLogger);

    // Disabling the mirrored plugin in ZavorthPluginKernel gates ServiceRegistry consumers
    kernel.disable(pluginId);
    expect(ServiceRegistry.has(token)).toBe(false);
    expect(() => ServiceRegistry.get(token)).toThrow(/disabled in ZavorthPluginKernel/i);

    // Re-enabling restores ServiceRegistry access
    kernel.enable(pluginId);
    expect(ServiceRegistry.has(token)).toBe(true);
    expect(ServiceRegistry.get(token)).toBe(fakeLogger);

    // Disposing through ServiceRegistry removes from ZavorthPluginKernel too
    ServiceRegistry.disposeAll();
    expect(onDispose).toHaveBeenCalledTimes(1);
    expect(kernel.getPluginState(pluginId)).toBeNull();
    expect(kernel.getService(serviceKey)).toBeUndefined();
  });

  it('allows worker_threads plugins to call ctx.getService and ctx.emit via RPC when permitted', async () => {
    const root = createTempDir();
    const entry = path.join(root, 'rpc-worker.mjs');
    fs.writeFileSync(
      entry,
      [
        'export async function apply(ctx) {',
        "  const cfg = await ctx.getService('host.config');",
        "  await ctx.emit('worker.ping', { mode: cfg.mode });",
        "  ctx.provide('worker.ack', true);",
        '}',
      ].join('\n'),
      'utf8',
    );

    const kernel = new ZavorthPluginKernel();
    const receivedEvents: unknown[] = [];
    kernel.register({
      id: 'host.provider',
      name: 'Host Provider',
      permissions: ['service.provide'],
      apply: (ctx) => {
        ctx.provide('host.config', { mode: 'kernel-live' });
        ctx.on('worker.ping', (payload) => {
          receivedEvents.push(payload);
        });
      },
    });

    const res = await executeBackendPluginInWorkerSandbox({
      entryFilePath: entry,
      pluginId: 'rpc-worker',
      permissions: ['service.consume', 'event.emit'],
      kernel,
      timeoutMs: 2_000,
    });

    expect(res.ok).toBe(true);
    expect(res.providedServices).toEqual(['worker.ack']);
    expect(receivedEvents).toEqual([{ mode: 'kernel-live' }]);
  });

  it('blocks worker_threads RPC getService and emit fail-closed when permissions are absent', async () => {
    const root = createTempDir();

    const noConsumeEntry = path.join(root, 'no-consume.mjs');
    fs.writeFileSync(
      noConsumeEntry,
      [
        'export async function apply(ctx) {',
        "  await ctx.getService('host.config');",
        '}',
      ].join('\n'),
      'utf8',
    );

    const kernel = new ZavorthPluginKernel();
    kernel.register({
      id: 'host.provider',
      name: 'Host Provider',
      permissions: ['service.provide'],
      apply: (ctx) => {
        ctx.provide('host.config', { secret: '123' });
      },
    });

    const deniedConsume = await executeBackendPluginInWorkerSandbox({
      entryFilePath: noConsumeEntry,
      pluginId: 'no-consume',
      permissions: [],
      kernel,
      timeoutMs: 2_000,
    });
    expect(deniedConsume.ok).toBe(false);
    expect(deniedConsume.error).toContain('service.consume');

    const noEmitEntry = path.join(root, 'no-emit.mjs');
    fs.writeFileSync(
      noEmitEntry,
      [
        'export async function apply(ctx) {',
        "  await ctx.emit('worker.ping', { bad: true });",
        '}',
      ].join('\n'),
      'utf8',
    );

    const deniedEmit = await executeBackendPluginInWorkerSandbox({
      entryFilePath: noEmitEntry,
      pluginId: 'no-emit',
      permissions: ['service.consume'],
      kernel,
      timeoutMs: 2_000,
    });
    expect(deniedEmit.ok).toBe(false);
    expect(deniedEmit.error).toContain('event.emit');
  });
});
