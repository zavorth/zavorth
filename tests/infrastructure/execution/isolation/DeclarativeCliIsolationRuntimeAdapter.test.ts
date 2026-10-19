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
  DeclarativeCliIsolationRuntimeAdapter,
  type DeclarativeEngineDefinition,
} from '../../../../src/infrastructure/execution/isolation/DeclarativeCliIsolationRuntimeAdapter.js';
import type {
  SpawnedEngineCommand,
} from '../../../../src/infrastructure/execution/isolation/ChildProcessIsolationAdapterBase.js';

function fakeChild(): ChildProcess {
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

class HermeticDeclarativeAdapter extends DeclarativeCliIsolationRuntimeAdapter {
  public readonly fake = fakeChild();
  public readonly spawnSpecs: SpawnedEngineCommand[] = [];

  protected launch(spawnSpec: SpawnedEngineCommand): ChildProcess {
    this.spawnSpecs.push(spawnSpec);
    return this.fake;
  }
}

const definition = (overrides: Partial<DeclarativeEngineDefinition> = {}): DeclarativeEngineDefinition => ({
  kind: 'container-docker',
  label: 'user-podman',
  probeCommand: 'podman --version',
  runTemplate: 'podman run --rm --network none -v {{cwd}}:/w my-sandbox:latest {{command}}',
  capabilities: { networking: true, memoryCap: true, ephemeralFs: true, gpu: false },
  ...overrides,
});

const mountSpec = (): IsolationMountSpec =>
  ({
    requiredKind: 'container-docker',
    networkMode: 'disabled',
    workspaceRoot: 'C:/tmp/work',
  }) as IsolationMountSpec;

describe('DeclarativeCliIsolationRuntimeAdapter (P7.c user-pluggable engine)', () => {
  it('probes availability through the injected runner', async () => {
    const probes: string[] = [];
    const adapter = new DeclarativeCliIsolationRuntimeAdapter({
      definition: definition(),
      probeRunner: async (probeCommand) => {
        probes.push(probeCommand);
        return true;
      },
    });
    await expect(adapter.isAvailable()).resolves.toBe(true);
    expect(probes).toEqual(['podman --version']);
  });

  it('isAvailable stays false when the probe fails — honest degradation', async () => {
    const adapter = new DeclarativeCliIsolationRuntimeAdapter({
      definition: definition(),
      probeRunner: async () => {
        throw new Error('engine missing');
      },
    });
    await expect(adapter.isAvailable()).resolves.toBe(false);
  });

  it('prepares a declarative handle carrying the engine label', async () => {
    const adapter = new DeclarativeCliIsolationRuntimeAdapter({
      definition: definition(),
      probeRunner: async () => true,
    });
    const handle = await adapter.prepare(mountSpec());
    expect(handle.kind).toBe('container-docker');
    expect(handle.metadata?.engineLabel).toBe('user-podman');
    expect(String(handle.metadata?.boundary)).toMatch(/declarative user engine/);
  });

  it('renders the run template with every declared placeholder', async () => {
    const adapter = new HermeticDeclarativeAdapter({
      definition: definition(),
      probeRunner: async () => true,
    });
    const handle = await adapter.prepare(mountSpec());
    const execution = adapter.execute(handle, { command: 'pytest', args: ['-q', 'tests'] } as IsolatedExecutionInput);
    queueMicrotask(() => (adapter.fake as unknown as EventEmitter).emit('close', null, null));
    await execution;
    const spec = adapter.spawnSpecs[0];
    expect(spec.shell).toBe(true);
    expect(spec.command).toBe(
      'podman run --rm --network none -v C:/tmp/work:/w my-sandbox:latest pytest -q tests',
    );
  });

  it('an empty rendered command fails closed', async () => {
    const adapter = new HermeticDeclarativeAdapter({
      definition: definition({ runTemplate: '   ' }),
      probeRunner: async () => true,
    });
    const handle = await adapter.prepare(mountSpec());
    await expect(adapter.execute(handle, { command: 'ls' } as IsolatedExecutionInput)).rejects.toThrow(
      /no runnable command/,
    );
  });

  it('inherits the activity-driven idle ladder with physical evidence', async () => {
    const stalls: Array<{ handleId: string; idleTimeoutMs: number; evidence?: PhysicalActivityEvidence }> = [];
    const adapter = new HermeticDeclarativeAdapter({
      definition: definition(),
      probeRunner: async () => true,
      onStall: (detail) => stalls.push(detail),
    });
    const handle = await adapter.prepare(mountSpec());
    const receipt = await adapter.execute(handle, {
      command: 'hang-forever',
      idleTimeoutMs: 150,
    } as IsolatedExecutionInput);
    expect(stalls.length).toBe(1);
    expect(stalls[0].idleTimeoutMs).toBe(150);
    expect(stalls[0].evidence).toBeDefined();
    expect(receipt.terminatedBySignal).toBe('SIGTERM');
  });
});
