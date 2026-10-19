import { describe, expect, it } from '@jest/globals';
import type { IsolationPlaneKind } from '../../../../src/domain/execution/isolation/IsolationPlaneKind.js';
import type {
  IIsolationRuntimeAdapter,
  IsolatedExecutionInput,
  IsolationHandle,
} from '../../../../src/domain/execution/isolation/IIsolationRuntimeAdapter.js';
import type { IsolationMountSpec } from '../../../../src/domain/execution/isolation/IsolationMountSpec.js';
import type { IsolatedExecutionReceipt } from '../../../../src/domain/execution/isolation/IsolatedExecutionReceipt.js';
import {
  ExecutionEngineRegistry,
  type ExecutionEngineDescriptor,
} from '../../../../src/infrastructure/execution/isolation/ExecutionEngineRegistry.js';

function fakeAdapter(kind: IsolationPlaneKind): IIsolationRuntimeAdapter {
  return {
    kind,
    isAvailable: async () => true,
    prepare: async (_spec: IsolationMountSpec): Promise<IsolationHandle> => {
      throw new Error('not implemented in fixture');
    },
    execute: async (_handle: IsolationHandle, _input: IsolatedExecutionInput): Promise<IsolatedExecutionReceipt> => {
      throw new Error('not implemented in fixture');
    },
    teardown: async () => {},
  } as IIsolationRuntimeAdapter;
}

function descriptor(
  kind: IsolationPlaneKind,
  label: string,
  capabilities: ExecutionEngineDescriptor['capabilities'],
): ExecutionEngineDescriptor {
  return { kind, label, capabilities, adapter: fakeAdapter(kind) };
}

describe('ExecutionEngineRegistry (P7.c agnostic engine balcão)', () => {
  it('registers engines and lists them with honest capabilities', () => {
    const registry = new ExecutionEngineRegistry();
    registry.register(
      descriptor('process-direct', 'host-child-process', {
        networking: false,
        memoryCap: false,
        ephemeralFs: false,
        gpu: false,
      }),
    );
    registry.register(
      descriptor('container-docker', 'docker-one-shot', {
        networking: true,
        memoryCap: true,
        ephemeralFs: true,
        gpu: false,
      }),
    );
    expect(registry.listEngines().length).toBe(2);
    expect(registry.describeEngine('container-docker', 'docker-one-shot')?.capabilities.memoryCap).toBe(true);
  });

  it('resolves the first registered adapter per kind — registration order is preference', () => {
    const registry = new ExecutionEngineRegistry();
    const first = fakeAdapter('container-docker');
    const second = fakeAdapter('container-docker');
    registry.register(
      descriptor('container-docker', 'user-podman', {
        networking: true,
        memoryCap: true,
        ephemeralFs: true,
        gpu: false,
      }),
    );
    // Reach into the descriptor to bind a specific adapter instance.
    registry.listEngines()[0].adapter = first;
    registry.register(
      descriptor('container-docker', 'docker-one-shot', {
        networking: true,
        memoryCap: true,
        ephemeralFs: true,
        gpu: false,
      }),
    );
    registry.listEngines()[1].adapter = second;
    expect(registry.resolve('container-docker')).toBe(first);
    expect(registry.preferredEngines()).toEqual([first]);
  });

  it('a user engine registered first overrides the built-in for its plane kind', () => {
    const registry = new ExecutionEngineRegistry();
    const userEngine = fakeAdapter('process-direct');
    registry.register(
      descriptor('process-direct', 'my-private-sandbox', {
        networking: true,
        memoryCap: true,
        ephemeralFs: true,
        gpu: false,
      }),
    );
    registry.listEngines()[0].adapter = userEngine;
    registry.register(
      descriptor('process-direct', 'host-child-process', {
        networking: false,
        memoryCap: false,
        ephemeralFs: false,
        gpu: false,
      }),
    );
    expect(registry.resolve('process-direct')).toBe(userEngine);
  });

  it('rejects duplicate kind::label registrations fail-closed', () => {
    const registry = new ExecutionEngineRegistry();
    registry.register(
      descriptor('process-direct', 'host-child-process', {
        networking: false,
        memoryCap: false,
        ephemeralFs: false,
        gpu: false,
      }),
    );
    expect(() =>
      registry.register(
        descriptor('process-direct', 'host-child-process', {
          networking: false,
          memoryCap: false,
          ephemeralFs: false,
          gpu: false,
        }),
      ),
    ).toThrow(/already registered/);
  });

  it('queries engines by capability honestly', () => {
    const registry = new ExecutionEngineRegistry();
    registry.register(
      descriptor('process-direct', 'host-child-process', {
        networking: false,
        memoryCap: false,
        ephemeralFs: false,
        gpu: false,
      }),
    );
    registry.register(
      descriptor('container-docker', 'docker-one-shot', {
        networking: true,
        memoryCap: true,
        ephemeralFs: true,
        gpu: false,
      }),
    );
    expect(registry.queryByCapability('memoryCap').length).toBe(1);
    expect(registry.queryByCapability('memoryCap')[0].label).toBe('docker-one-shot');
    expect(registry.queryByCapability('gpu').length).toBe(0);
  });

  it('resolving an unknown kind returns null instead of guessing', () => {
    const registry = new ExecutionEngineRegistry();
    expect(registry.resolve('wasm-sandbox')).toBeNull();
    expect(registry.preferredEngines()).toEqual([]);
  });
});
