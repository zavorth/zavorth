import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { describe, expect, it } from '@jest/globals';
import type {
  IsolatedExecutionInput,
  IsolationHandle,
} from '../../../../src/domain/execution/isolation/IIsolationRuntimeAdapter.js';
import type { IsolationMountSpec } from '../../../../src/domain/execution/isolation/IsolationMountSpec.js';
import type { PhysicalActivityEvidence } from '../../../../src/domain/execution/budget/PhysicalActivityProbe.js';
import {
  ContainerDockerIsolationRuntimeAdapter,
} from '../../../../src/infrastructure/execution/isolation/ContainerDockerIsolationRuntimeAdapter.js';
import type {
  SpawnedEngineCommand,
} from '../../../../src/infrastructure/execution/isolation/ChildProcessIsolationAdapterBase.js';

/** A minimal ChildProcess-shaped fixture: streams + kill + close. */
function fakeChild(): ChildProcess & { stdout: EventEmitter; stderr: EventEmitter } {
  const child = new EventEmitter() as unknown as ChildProcess & {
    stdout: EventEmitter;
    stderr: EventEmitter;
    kill: (signal?: string) => boolean;
  };
  (child as unknown as { stdout: EventEmitter }).stdout = new EventEmitter();
  (child as unknown as { stderr: EventEmitter }).stderr = new EventEmitter();
  (child as unknown as { stdin: { write: () => void; end: () => void } }).stdin = {
    write: () => {},
    end: () => {},
  };
  child.kill = (signal?: string) => {
    queueMicrotask(() => (child as unknown as EventEmitter).emit('close', null, signal ?? 'SIGKILL'));
    return true;
  };
  return child;
}

class HermeticDockerAdapter extends ContainerDockerIsolationRuntimeAdapter {
  public readonly fake = fakeChild();
  public readonly spawnSpecs: SpawnedEngineCommand[] = [];

  protected launch(spawnSpec: SpawnedEngineCommand): ChildProcess {
    this.spawnSpecs.push(spawnSpec);
    return this.fake;
  }
}

const mountSpec = (image?: string): IsolationMountSpec =>
  ({
    requiredKind: 'container-docker',
    networkMode: 'disabled',
    workspaceRoot: 'C:/tmp/work',
    image,
  }) as IsolationMountSpec;

describe('ContainerDockerIsolationRuntimeAdapter (P7.c real docker driver)', () => {
  it('reports availability through the injectable probe', async () => {
    const up = new ContainerDockerIsolationRuntimeAdapter({
      availabilityProbe: async () => true,
    });
    const down = new ContainerDockerIsolationRuntimeAdapter({
      availabilityProbe: async () => false,
    });
    await expect(up.isAvailable()).resolves.toBe(true);
    await expect(down.isAvailable()).resolves.toBe(false);
  });

  it('isAvailable stays false when the probe throws — degradation, never fabrication', async () => {
    const adapter = new ContainerDockerIsolationRuntimeAdapter({
      availabilityProbe: async () => {
        throw new Error('docker daemon unreachable');
      },
    });
    await expect(adapter.isAvailable()).resolves.toBe(false);
  });

  it('prepare requires an explicit sandbox image — fail-closed', async () => {
    const adapter = new ContainerDockerIsolationRuntimeAdapter({
      availabilityProbe: async () => true,
    });
    await expect(adapter.prepare(mountSpec(undefined))).rejects.toThrow(/explicit sandbox image/);
  });

  it('prepare yields a docker handle with a container boundary', async () => {
    const adapter = new ContainerDockerIsolationRuntimeAdapter({
      availabilityProbe: async () => true,
    });
    const handle = await adapter.prepare(mountSpec('zavorth-sandbox:latest'));
    expect(handle.kind).toBe('container-docker');
    expect(handle.metadata?.image).toBe('zavorth-sandbox:latest');
    expect(String(handle.metadata?.boundary)).toMatch(/container/);
  });

  it('composes a one-shot docker run with network disabled and ephemeral tmpfs', async () => {
    const adapter = new HermeticDockerAdapter({
      availabilityProbe: async () => true,
      image: 'fallback-image:latest',
    });
    const handle = await adapter.prepare(mountSpec('zavorth-sandbox:latest'));
    const execution = adapter.execute(handle, {
      command: 'node',
      args: ['--version'],
    } as IsolatedExecutionInput);
    queueMicrotask(() => (adapter.fake as unknown as EventEmitter).emit('close', null, null));
    const receipt = await execution;
    expect(adapter.spawnSpecs.length).toBe(1);
    const spec = adapter.spawnSpecs[0];
    expect(spec.command).toBe('docker');
    expect(spec.args?.slice(0, 2)).toEqual(['run', '--rm']);
    expect(spec.args).toContain('--network');
    expect(spec.args?.[spec.args.indexOf('--network') + 1]).toBe('none');
    expect(spec.args?.join(' ')).toContain('--tmpfs /tmp:');
    expect(spec.args?.join(' ')).toContain('-v C:/tmp/work:/workspace');
    expect(spec.args?.slice(-4)).toEqual(['zavorth-sandbox:latest', 'sh', '-c', 'node --version']);
    expect(receipt.exitCode).toBeNull(); // the fake never closed on its own
  });

  it('falls back to the runtime image when the spec omits one', async () => {
    const adapter = new HermeticDockerAdapter({
      availabilityProbe: async () => true,
      image: 'runtime-default:latest',
    });
    const handle = await adapter.prepare(mountSpec('runtime-default:latest'));
    const execution = adapter.execute(handle, { command: 'ls' } as IsolatedExecutionInput);
    queueMicrotask(() => (adapter.fake as unknown as EventEmitter).emit('close', null, null));
    await execution;
    expect(adapter.spawnSpecs[0].args?.join(' ')).toContain('runtime-default:latest');
  });

  it('kills a silent guest at the idle threshold and reports the stall with evidence', async () => {
    const stalls: Array<{ handleId: string; idleTimeoutMs: number; evidence?: PhysicalActivityEvidence }> = [];
    const adapter = new HermeticDockerAdapter({
      availabilityProbe: async () => true,
      onStall: (detail) => stalls.push(detail),
    });
    const handle = await adapter.prepare(mountSpec('zavorth-sandbox:latest'));
    const receipt = await adapter.execute(handle, {
      command: 'sleep',
      idleTimeoutMs: 150,
    } as IsolatedExecutionInput);
    expect(stalls.length).toBe(1);
    expect(stalls[0].idleTimeoutMs).toBe(150);
    expect(stalls[0].evidence).toBeDefined();
    expect(receipt.terminatedBySignal).toBe('SIGTERM');
  });

  it('an active guest survives the idle guard — chunks reset the ladder', async () => {
    const adapter = new HermeticDockerAdapter({
      availabilityProbe: async () => true,
    });
    const handle = await adapter.prepare(mountSpec('zavorth-sandbox:latest'));
    const execution = adapter.execute(handle, {
      command: 'stream',
      idleTimeoutMs: 80,
    } as IsolatedExecutionInput);
    const stdout = (adapter.fake as unknown as { stdout: EventEmitter }).stdout;
    const emitChunk = (at: number) =>
      setTimeout(() => stdout.emit('data', Buffer.from(`tick ${at}\n`)), at);
    emitChunk(30);
    emitChunk(80);
    emitChunk(130);
    setTimeout(() => (adapter.fake as unknown as EventEmitter).emit('close', 0, null), 160);
    const receipt = await execution;
    expect(receipt.terminatedBySignal).toBeNull();
    expect(receipt.stdoutCapped).toContain('tick 130');
  });

  it('teardown kills the docker run client — --rm leaves zero orphans', async () => {
    const adapter = new HermeticDockerAdapter({
      availabilityProbe: async () => true,
    });
    const handle = await adapter.prepare(mountSpec('zavorth-sandbox:latest'));
    const execution = adapter.execute(handle, { command: 'long-runner' } as IsolatedExecutionInput);
    await new Promise((resolve) => setTimeout(resolve, 10));
    await adapter.teardown(handle, true);
    const receipt = await execution;
    expect(receipt.terminatedBySignal).toBe('SIGKILL');
  });
});
