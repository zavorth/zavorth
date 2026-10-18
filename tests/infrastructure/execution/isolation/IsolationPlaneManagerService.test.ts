import { IsolationPlaneManagerService } from '../../../../src/infrastructure/execution/isolation/IsolationPlaneManagerService.js';
import type {
  IIsolationRuntimeAdapter,
  IsolatedExecutionInput,
  IsolationHandle,
} from '../../../../src/domain/execution/isolation/IIsolationRuntimeAdapter.js';
import type { IsolationMountSpec } from '../../../../src/domain/execution/isolation/IsolationMountSpec.js';
import { parseIsolationMountSpec } from '../../../../src/domain/execution/isolation/IsolationMountSpec.js';

function specOf(requiredKind: string): IsolationMountSpec {
  const parsed = parseIsolationMountSpec({ requiredKind });
  if (!parsed) {
    throw new Error('fixture spec must parse');
  }
  return parsed;
}

function validReceipt() {
  return {
    exitCode: 0,
    durationMs: 5,
    cpuTimeMs: null,
    memoryPeakBytes: null,
    stdoutCapped: 'ok',
    stderrCapped: '',
    sha256Artifacts: [],
    terminatedBySignal: null,
  };
}

function mockAdapter(
  kind: IIsolationRuntimeAdapter['kind'],
  opts: {
    available?: boolean;
    receipt?: unknown;
    hangGraceful?: boolean;
    rejectGraceful?: boolean;
    rejectForce?: boolean;
  } = {},
) {
  const calls: Array<{ method: string; force?: boolean }> = [];
  const specs: IsolationMountSpec[] = [];
  const adapter: IIsolationRuntimeAdapter = {
    kind,
    isAvailable: async () => opts.available ?? true,
    prepare: async (spec) => {
      calls.push({ method: 'prepare' });
      specs.push(spec);
      return { handleId: `iso-${kind}-1`, kind, preparedAt: '2026-06-01T12:00:00.000Z' };
    },
    execute: async (_handle: IsolationHandle, _invocation: IsolatedExecutionInput) => {
      calls.push({ method: 'execute' });
      return (opts.receipt ?? validReceipt()) as ReturnType<typeof validReceipt>;
    },
    teardown: async (_handle: IsolationHandle, force?: boolean) => {
      calls.push({ method: 'teardown', force: force === true });
      if (opts.hangGraceful && force !== true) {
        return new Promise<void>(() => {});
      }
      if (opts.rejectGraceful && force !== true) {
        throw new Error('graceful teardown failed');
      }
      if (force === true && opts.rejectForce) {
        throw new Error('force teardown failed');
      }
    },
  };
  return { adapter, calls, specs };
}

const fakeHandle = (kind: IIsolationRuntimeAdapter['kind']): IsolationHandle => ({
  handleId: 'iso-ghost-1',
  kind,
  preparedAt: '2026-06-01T12:00:00.000Z',
});

describe('IsolationPlaneManagerService (P1.d lifecycle + fail-closed)', () => {
  it('registers and resolves adapters; duplicate kinds fail closed', () => {
    const manager = new IsolationPlaneManagerService();
    const { adapter } = mockAdapter('container-docker');
    manager.register(adapter);
    expect(manager.resolve('container-docker')).toBe(adapter);
    expect(manager.listKinds()).toEqual(['container-docker']);
    expect(manager.size).toBe(1);
    expect(() => manager.register(mockAdapter('container-docker').adapter)).toThrow('already registered');
    expect(manager.unregister('container-docker')).toBe(true);
    expect(manager.size).toBe(0);
  });

  it('prepare fails closed when the required plane has no adapter', async () => {
    const manager = new IsolationPlaneManagerService();
    await expect(manager.prepare(specOf('container-docker'))).rejects.toThrow(
      "isolation plane 'container-docker' is not available; fail-closed (no degradation allowed by policy)",
    );
  });

  it('prepare fails closed when the adapter declares itself unavailable', async () => {
    const manager = new IsolationPlaneManagerService();
    manager.register(mockAdapter('microvm', { available: false }).adapter);
    await expect(manager.prepare(specOf('microvm'))).rejects.toThrow("isolation plane 'microvm' is not available");
  });

  it('degrades only when policy explicitly allows it', async () => {
    const manager = new IsolationPlaneManagerService();
    manager.register(mockAdapter('container-docker', { available: false }).adapter);
    manager.register(mockAdapter('process-direct').adapter);

    await expect(manager.prepare(specOf('container-docker'))).rejects.toThrow('no degradation allowed');

    const preparation = await manager.prepare(specOf('container-docker'), {
      allowDegradationTo: 'process-direct',
    });
    expect(preparation.degradedFrom).toBe('container-docker');
    expect(preparation.handle.kind).toBe('process-direct');
    expect(preparation.reason).toContain("degraded to 'process-direct' per explicit policy");
  });

  it('fails loud when the degradation target is unavailable too', async () => {
    const manager = new IsolationPlaneManagerService();
    manager.register(mockAdapter('microvm', { available: false }).adapter);
    manager.register(mockAdapter('process-direct', { available: false }).adapter);
    await expect(
      manager.prepare(specOf('microvm'), { allowDegradationTo: 'process-direct' }),
    ).rejects.toThrow("degradation target 'process-direct' is not available either");
  });

  it('runs the full prepare -> execute -> teardown lifecycle with a mock container', async () => {
    const manager = new IsolationPlaneManagerService();
    const { adapter, calls } = mockAdapter('container-docker');
    manager.register(adapter);

    const preparation = await manager.prepare(specOf('container-docker'));
    const receipt = await manager.execute(preparation.handle, { command: 'demo' });
    expect(receipt.exitCode).toBe(0);
    await manager.teardown(preparation.handle);

    expect(calls.map((call) => call.method)).toEqual(['prepare', 'execute', 'teardown']);
    expect(calls[2]?.force).toBe(false);
  });

  it('validates adapter receipts fail-closed', async () => {
    const manager = new IsolationPlaneManagerService();
    manager.register(mockAdapter('wasm-sandbox', { receipt: { exitCode: 'ok' } }).adapter);
    const preparation = await manager.prepare(specOf('wasm-sandbox'));
    await expect(manager.execute(preparation.handle, { command: 'demo' })).rejects.toThrow(
      'invalid execution receipt; fail-closed',
    );
  });

  it('rejects execution and teardown of unknown handles', async () => {
    const manager = new IsolationPlaneManagerService();
    manager.register(mockAdapter('process-direct').adapter);
    await expect(manager.execute(fakeHandle('process-direct'), { command: 'x' })).rejects.toThrow(
      "unknown isolation handle 'iso-ghost-1'",
    );
    await expect(manager.teardown(fakeHandle('process-direct'))).rejects.toThrow('unknown isolation handle');
  });

  it('escalates to the hard kill when graceful teardown hangs', async () => {
    const manager = new IsolationPlaneManagerService({ gracefulTeardownTimeoutMs: 50 });
    const { adapter, calls } = mockAdapter('container-docker', { hangGraceful: true });
    manager.register(adapter);

    const preparation = await manager.prepare(specOf('container-docker'));
    await manager.teardown(preparation.handle);

    const teardownCalls = calls.filter((call) => call.method === 'teardown');
    expect(teardownCalls.map((call) => call.force)).toEqual([false, true]);
  });

  it('escalates to the hard kill when graceful teardown fails', async () => {
    const manager = new IsolationPlaneManagerService();
    const { adapter, calls } = mockAdapter('container-docker', { rejectGraceful: true });
    manager.register(adapter);

    const preparation = await manager.prepare(specOf('container-docker'));
    await manager.teardown(preparation.handle);

    const teardownCalls = calls.filter((call) => call.method === 'teardown');
    expect(teardownCalls.map((call) => call.force)).toEqual([false, true]);
  });

  it('propagates loud when even the hard kill fails — zero silent orphans', async () => {
    const manager = new IsolationPlaneManagerService({ gracefulTeardownTimeoutMs: 50 });
    const { adapter } = mockAdapter('container-docker', { rejectGraceful: true, rejectForce: true });
    manager.register(adapter);

    const preparation = await manager.prepare(specOf('container-docker'));
    await expect(manager.teardown(preparation.handle)).rejects.toThrow('force teardown failed');
  });

  it('double teardown of the same handle fails closed', async () => {
    const manager = new IsolationPlaneManagerService();
    manager.register(mockAdapter('process-direct').adapter);
    const preparation = await manager.prepare(specOf('process-direct'));
    await manager.teardown(preparation.handle);
    await expect(manager.teardown(preparation.handle)).rejects.toThrow('unknown isolation handle');
  });

  it('rejects a non-positive grace window at construction', () => {
    expect(() => new IsolationPlaneManagerService({ gracefulTeardownTimeoutMs: 0 })).toThrow();
    expect(() => new IsolationPlaneManagerService({ gracefulTeardownTimeoutMs: -1 })).toThrow();
    expect(() => new IsolationPlaneManagerService({ gracefulTeardownTimeoutMs: Number.NaN })).toThrow();
  });
});
