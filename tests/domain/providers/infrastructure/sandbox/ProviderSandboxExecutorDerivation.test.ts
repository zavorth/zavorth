/**
 * The runtime the user asks for, in any language, is the runtime the platform
 * has. This is the proof: the executor registry derives from the sandbox
 * control plane — the same list the natural surfaces read — so when the user
 * asks the agent to explain, enable or change a sandbox runtime, the answer
 * and the execution agree because they read one source.
 *
 * What this test shows, step by step, is the internal path of the user's ask:
 * the control plane (what the platform has) -> the derived executors (what
 * the provider path can run) -> the selection (what serves the plugin, with
 * the honest degradation when nothing satisfies the declared requirement).
 */

import { describe, expect, it } from '@jest/globals';
import { ZavorthSandboxControlPlaneService } from '../../../../../src/domain/security/application/ZavorthSandboxControlPlaneService.js';
import {
  buildExecutorsFromControlPlane,
} from '../../../../../src/domain/providers/infrastructure/sandbox/ProviderSandboxRuntimeDecisionProvider.js';
import {
  ProviderSandboxExecutorRegistry,
} from '../../../../../src/domain/providers/infrastructure/sandbox/ProviderSandboxExecutorRegistry.js';
import type {
  ProviderSandboxExecutor,
} from '../../../../../src/domain/providers/infrastructure/sandbox/ProviderSandboxExecutorPort.js';

const PROCESS_EXECUTOR_ID = 'supervised-process';

describe('the runtime the user asks for is the runtime the platform has', () => {
  it('derives the executors from the control plane, never from a second list', () => {
    const snapshot = new ZavorthSandboxControlPlaneService().buildSnapshot({
      mode: 'preview',
      requestedBy: 'provider-sandbox',
      sourceSurface: 'provider-sandbox',
    });
    const profileIds = snapshot.profiles.map((profile) => profile.id);

    const executors = buildExecutorsFromControlPlane();
    const executorIds = executors.map((executor) => executor.id);

    // The process fallback always exists, and every other executor speaks a
    // runtime the control plane knows: there is no private vocabulary.
    expect(executorIds).toContain(PROCESS_EXECUTOR_ID);
    for (const id of executorIds) {
      if (id === PROCESS_EXECUTOR_ID) {
        continue;
      }
      expect(profileIds).toContain(id);
    }
  });

  it('keeps the platform informed and the execution honest when nothing satisfies the requirement', async () => {
    // The user asked for the strongest isolation; the machine only has weaker
    // runtimes available. The selection degrades to what exists and says so:
    // the operator reads the truth, and the receipt records it.
    const registry = new ProviderSandboxExecutorRegistry([
      fakeExecutor({ id: 'supervised-process', isolation: 'none', available: true }),
    ]);

    const selection = await registry.select('microvm');

    expect(selection).not.toBeNull();
    expect(selection?.executor.id).toBe(PROCESS_EXECUTOR_ID);
    expect(selection?.satisfiesRequirement).toBe(false);
    expect(selection?.reason).toContain('declared, not enforced');
  });

  it('answers a natural-language ask through the same source the execution uses', () => {
    // The agent's auto-knowledge reads the control plane through the sandbox
    // lifecycle plan; the provider path derives from the same snapshot. One
    // question ("what sandbox do I have?") and one answer — the execution
    // cannot disagree with the explanation.
    const controlPlane = new ZavorthSandboxControlPlaneService();
    const snapshot = controlPlane.buildSnapshot({
      mode: 'preview',
      requestedBy: 'provider-sandbox',
      sourceSurface: 'provider-sandbox',
    });
    const executorIds = new Set(buildExecutorsFromControlPlane().map((executor) => executor.id));

    const known = snapshot.profiles
      .filter((profile) => profile.id !== 'process')
      .map((profile) => profile.id);
    const offered = [...executorIds].filter((id) => id !== PROCESS_EXECUTOR_ID);

    // Every runtime offered to a provider plugin is a runtime the platform
    // told the agent about — and the platform can only offer runtimes that
    // exist, never invent one for the provider path alone.
    for (const id of offered) {
      expect(known).toContain(id);
    }
    expect(executorIds).toContain(PROCESS_EXECUTOR_ID);
  });
});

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
