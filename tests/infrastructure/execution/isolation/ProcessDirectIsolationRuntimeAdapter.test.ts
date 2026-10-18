import { ProcessDirectIsolationRuntimeAdapter } from '../../../../src/infrastructure/execution/isolation/ProcessDirectIsolationRuntimeAdapter.js';
import { parseIsolationMountSpec } from '../../../../src/domain/execution/isolation/IsolationMountSpec.js';
import { ISOLATION_OUTPUT_CAP_CHARS } from '../../../../src/domain/execution/isolation/IsolatedExecutionReceipt.js';

function spec(): ReturnType<typeof parseIsolationMountSpec> {
  const parsed = parseIsolationMountSpec({ requiredKind: 'process-direct' });
  if (!parsed) {
    throw new Error('fixture spec must parse');
  }
  return parsed;
}

describe('ProcessDirectIsolationRuntimeAdapter (P1.d local-first runtime)', () => {
  it('prepares a logical handle with honest no-boundary metadata', async () => {
    const adapter = new ProcessDirectIsolationRuntimeAdapter();
    expect(await adapter.isAvailable()).toBe(true);

    const handle = await adapter.prepare(spec());
    expect(handle.handleId).toMatch(/^iso-process-direct-2026-|^iso-process-direct-/);
    expect(handle.kind).toBe('process-direct');
    expect(handle.metadata?.boundary).toContain('none');
    expect(handle.metadata?.networkMode).toBe('open');
  });

  it('executes a real command and reports a deterministic receipt', async () => {
    const adapter = new ProcessDirectIsolationRuntimeAdapter();
    const handle = await adapter.prepare(spec());

    const receipt = await adapter.execute(handle, {
      command: process.execPath,
      args: ['-e', "console.log('hello isolation')"],
    });

    expect(receipt.exitCode).toBe(0);
    expect(receipt.stdoutCapped).toContain('hello isolation');
    expect(receipt.terminatedBySignal).toBeNull();
    expect(receipt.cpuTimeMs).toBeNull();
    expect(receipt.memoryPeakBytes).toBeNull();
    expect(receipt.sha256Artifacts).toEqual([]);
    expect(receipt.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('reports the exit code of a failing command', async () => {
    const adapter = new ProcessDirectIsolationRuntimeAdapter();
    const handle = await adapter.prepare(spec());

    const receipt = await adapter.execute(handle, {
      command: process.execPath,
      args: ['-e', 'process.exit(3)'],
    });
    expect(receipt.exitCode).toBe(3);
  });

  it('terminates runaways through the timeout ladder', async () => {
    const adapter = new ProcessDirectIsolationRuntimeAdapter();
    const handle = await adapter.prepare(spec());

    const receipt = await adapter.execute(handle, {
      command: process.execPath,
      args: ['-e', 'setTimeout(() => {}, 60000)'],
      timeoutMs: 150,
    });

    // Platform-safe proof of termination: the 60s sleeper never completed.
    expect(receipt.exitCode).not.toBe(0);
    expect(receipt.durationMs).toBeLessThan(5_000);
  });

  it('forced teardown kills a live child without leaving orphans', async () => {
    const adapter = new ProcessDirectIsolationRuntimeAdapter();
    const handle = await adapter.prepare(spec());

    const execution = adapter.execute(handle, {
      command: process.execPath,
      args: ['-e', 'setTimeout(() => {}, 60000)'],
    });
    await adapter.teardown(handle, true);
    const receipt = await execution;

    expect(receipt.exitCode).not.toBe(0);
    expect(receipt.durationMs).toBeLessThan(5_000);
  });

  it('graceful teardown of an idle handle is a no-op', async () => {
    const adapter = new ProcessDirectIsolationRuntimeAdapter();
    const handle = await adapter.prepare(spec());
    await adapter.teardown(handle);
  });

  it('caps captured output honestly', async () => {
    const adapter = new ProcessDirectIsolationRuntimeAdapter();
    const handle = await adapter.prepare(spec());

    const receipt = await adapter.execute(handle, {
      command: process.execPath,
      args: ['-e', "console.log('x'.repeat(30000))"],
    });

    expect(receipt.stdoutCapped.length).toBeLessThanOrEqual(ISOLATION_OUTPUT_CAP_CHARS + '…(truncated)'.length);
    expect(receipt.stdoutCapped.endsWith('…(truncated)')).toBe(true);
  });
});
