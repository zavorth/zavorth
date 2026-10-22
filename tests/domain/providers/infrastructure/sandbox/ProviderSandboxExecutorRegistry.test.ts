/**
 * The registry of provider plugin executors.
 *
 * The registry is where the "mind" of the sandbox lives: the runtimes that
 * can run a plugin, in priority order. A new runtime — a microvm, a private
 * cluster, an enterprise sandbox — is one more executor in the list.
 */

import { describe, expect, it } from '@jest/globals';
import {
  ProviderSandboxExecutorRegistry,
} from '../../../../../src/domain/providers/infrastructure/sandbox/ProviderSandboxExecutorRegistry.js';
import type {
  ProviderSandboxExecutor,
} from '../../../../../src/domain/providers/infrastructure/sandbox/ProviderSandboxExecutorPort.js';

function fakeExecutor(input: {
  id: string;
  isolation: 'none' | 'container' | 'microvm';
  available?: boolean;
}): ProviderSandboxExecutor {
  return {
    id: input.id,
    isolation: input.isolation,
    isAvailable: async () => input.available !== false,
    spawn: async () => {
      throw new Error('The fake executor does not spawn.');
    },
  };
}

describe('provider sandbox executor registry', () => {
  it('picks the strongest available runtime that satisfies the requirement', async () => {
    const registry = new ProviderSandboxExecutorRegistry([
      fakeExecutor({ id: 'microvm', isolation: 'microvm' }),
      fakeExecutor({ id: 'docker', isolation: 'container' }),
      fakeExecutor({ id: 'supervised-process', isolation: 'none' }),
    ]);

    const selection = await registry.select('container');

    expect(selection?.executor.id).toBe('microvm');
    expect(selection?.satisfiesRequirement).toBe(true);
  });

  it('ignores a runtime that is not available', async () => {
    const registry = new ProviderSandboxExecutorRegistry([
      fakeExecutor({ id: 'docker', isolation: 'container', available: false }),
      fakeExecutor({ id: 'supervised-process', isolation: 'none' }),
    ]);

    const selection = await registry.select('container');

    expect(selection?.executor.id).toBe('supervised-process');
    expect(selection?.satisfiesRequirement).toBe(false);
    expect(selection?.reason).toContain('declared, not enforced');
  });

  it('degrades to the child process and says so when nothing satisfies the requirement', async () => {
    const registry = new ProviderSandboxExecutorRegistry([
      fakeExecutor({ id: 'supervised-process', isolation: 'none' }),
    ]);

    const selection = await registry.select('microvm');

    expect(selection?.executor.id).toBe('supervised-process');
    expect(selection?.satisfiesRequirement).toBe(false);
    expect(selection?.requirement).toBe('microvm');
  });

  it('accepts a runtime the platform did not know about', async () => {
    const registry = new ProviderSandboxExecutorRegistry([
      fakeExecutor({ id: 'private-enterprise-runtime', isolation: 'microvm' }),
    ]);

    const selection = await registry.select('microvm');

    expect(selection?.executor.id).toBe('private-enterprise-runtime');
    expect(selection?.satisfiesRequirement).toBe(true);
  });

  it('has no runtime to offer when none is available', async () => {
    const registry = new ProviderSandboxExecutorRegistry([
      fakeExecutor({ id: 'docker', isolation: 'container', available: false }),
    ]);

    expect(await registry.select('container')).toBeNull();
  });
});
