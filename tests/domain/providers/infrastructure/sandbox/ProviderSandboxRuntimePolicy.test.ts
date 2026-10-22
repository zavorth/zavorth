/**
 * The runtime plan of a provider plugin.
 *
 * The plan is the decision the platform makes about how a plugin is served:
 * a plugin that declares nothing keeps running in-process, and a plugin that
 * declares a profile that needs execution runs supervised.
 */

import { describe, expect, it } from '@jest/globals';
import {
  planProviderSandbox,
  resolveIsolationRequirement,
} from '../../../../../src/domain/providers/infrastructure/sandbox/ProviderSandboxRuntimePolicy.js';

describe('provider sandbox runtime plan', () => {
  it('keeps a plugin without a declaration in-process', () => {
    const plan = planProviderSandbox({});

    expect(plan.runtime).toBe('in-process');
    expect(plan.isolation).toBe('none');
    expect(plan.sandboxProfile).toBeNull();
    expect(plan.permissions).toEqual([]);
  });

  it('keeps a metadata-only plugin in-process', () => {
    const plan = planProviderSandbox({ sandboxProfile: 'metadata-only' });

    expect(plan.runtime).toBe('in-process');
    expect(plan.isolation).toBe('none');
  });

  it('runs a plugin that declares a profile supervised', () => {
    const plan = planProviderSandbox({
      sandboxProfile: 'networked',
      permissions: [
        { kind: 'network.http', scope: 'external', reason: 'reaches the endpoint', required: true },
      ],
    });

    expect(plan.runtime).toBe('supervised-process');
    expect(plan.isolation).toBe('container');
    expect(plan.permissions).toHaveLength(1);
  });

  it('runs a local runtime supervised', () => {
    const plan = planProviderSandbox({ sandboxProfile: 'local-exec' });

    expect(plan.runtime).toBe('supervised-process');
    expect(plan.isolation).toBe('container');
  });

  it('maps every declared profile to the execution vocabulary', () => {
    expect(resolveIsolationRequirement('metadata-only')).toBe('none');
    expect(resolveIsolationRequirement('restricted')).toBe('container');
    expect(resolveIsolationRequirement('networked')).toBe('container');
    expect(resolveIsolationRequirement('local-exec')).toBe('container');
    expect(resolveIsolationRequirement(null)).toBe('none');
  });
});
