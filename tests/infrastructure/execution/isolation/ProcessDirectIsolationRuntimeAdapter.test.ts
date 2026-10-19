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

  it('keeps an active process alive under the idle guard — chunks reset the ladder', async () => {
    const adapter = new ProcessDirectIsolationRuntimeAdapter();
    const handle = await adapter.prepare(spec());

    // The child emits a chunk every 250ms for ~1.25s and then exits cleanly;
    // every chunk RESETS the 1s idle ladder, so it is never killed.
    const receipt = await adapter.execute(handle, {
      command: process.execPath,
      args: [
        '-e',
        "let n=0; const t=setInterval(()=>{console.log('tick'); if(++n>=5){clearInterval(t); process.exit(0);}},250);",
      ],
      idleTimeoutMs: 1_000,
    });

    expect(receipt.exitCode).toBe(0);
    expect(receipt.stdoutCapped).toContain('tick');
    expect(receipt.terminatedBySignal).toBeNull();
  });

  it('kills a silent process at the idle threshold and reports the stall with physical evidence', async () => {
    const stalls: Array<{ handleId: string; idleTimeoutMs: number; evidence?: unknown }> = [];
    const adapter = new ProcessDirectIsolationRuntimeAdapter({
      onStall: (detail) => {
        stalls.push(detail);
      },
    });
    const handle = await adapter.prepare(spec());

    const receipt = await adapter.execute(handle, {
      command: process.execPath,
      args: ['-e', 'setTimeout(() => {}, 60000)'],
      idleTimeoutMs: 300,
    });

    // The zombie was detected and terminated well before any natural end.
    expect(stalls.length).toBeGreaterThanOrEqual(1);
    expect(stalls[0]?.idleTimeoutMs).toBe(300);
    expect(stalls[0]?.evidence).toBeDefined();
    expect(receipt.exitCode).not.toBe(0);
    expect(receipt.durationMs).toBeLessThan(5_000);
  });
});
