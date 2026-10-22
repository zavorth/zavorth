import { describe, expect, it } from '@jest/globals';
import {
  CORE_BUILD_SPEC,
  CORE_ORCHESTRATOR_SPEC,
  CORE_PLAN_SPEC,
  ModeErrorCode,
  ModeRegistry,
  ModeResolver,
  composeWithParent,
  modeSpecSchema,
  parseModeSpec,
  resolveSpecChain,
} from '../../../src/domain/modes/index.js';

describe('native modes (core/plan, core/build, core/orchestrator)', () => {
  it('ships the three native specs as active core specs', () => {
    for (const spec of [CORE_PLAN_SPEC, CORE_BUILD_SPEC, CORE_ORCHESTRATOR_SPEC]) {
      expect(spec.source).toBe('core');
      expect(spec.status).toBe('active');
      expect(modeSpecSchema.safeParse(spec).success).toBe(true);
    }
  });

  it('core/plan is read-only with no network and no mutating capabilities', () => {
    expect(CORE_PLAN_SPEC.security.requestedTier).toBe('read-only');
    expect(CORE_PLAN_SPEC.security.ceiling).toBe('read-only');
    expect(CORE_PLAN_SPEC.security.network).toBe(false);
    expect(CORE_PLAN_SPEC.capabilities.deny).toContain('write_files');
    expect(CORE_PLAN_SPEC.capabilities.deny).toContain('execute_commands');
    expect(CORE_PLAN_SPEC.tools?.deny).toEqual(
      expect.arrayContaining(['edit', 'multiedit', 'apply_patch', 'notebook_edit', 'bash', 'workflow', 'change_directory']),
    );
  });

  it('core/build requests the execute tier and keeps destructive actions out', () => {
    expect(CORE_BUILD_SPEC.security.requestedTier).toBe('execute');
    expect(CORE_BUILD_SPEC.capabilities.allow).toContain('execute_commands');
    expect(CORE_BUILD_SPEC.capabilities.allow).toContain('run_tests');
    expect(CORE_BUILD_SPEC.capabilities.deny).toContain('delete');
    expect(CORE_BUILD_SPEC.security.network).toBe(false);
  });

  it('core/orchestrator delegates and never exceeds its own ceiling', () => {
    expect(CORE_ORCHESTRATOR_SPEC.security.requestedTier).toBe('workspace');
    expect(CORE_ORCHESTRATOR_SPEC.security.ceiling).toBe('execute');
    expect(CORE_ORCHESTRATOR_SPEC.capabilities.allow).toContain('delegate');
    expect(CORE_ORCHESTRATOR_SPEC.capabilities.allow).not.toContain('execute_commands');
  });

  it('registers all three natively and resolves them with handoffs intact', () => {
    const registry = new ModeRegistry();
    registry.register(CORE_BUILD_SPEC, { allowCoreRegistration: true });
    registry.register(CORE_ORCHESTRATOR_SPEC, { allowCoreRegistration: true });
    registry.register(CORE_PLAN_SPEC, { allowCoreRegistration: true });

    const resolver = new ModeResolver(registry);
    for (const spec of [CORE_PLAN_SPEC, CORE_BUILD_SPEC, CORE_ORCHESTRATOR_SPEC]) {
      const resolved = resolver.resolve(spec.id);
      expect(resolved.id).toBe(spec.id);
      for (const target of resolved.handoff.allowedTargets) {
        expect(registry.has(target)).toBe(true);
      }
    }
  });

  it('refuses to resolve a mode whose handoff targets are missing', () => {
    const registry = new ModeRegistry();
    registry.register(CORE_PLAN_SPEC, { allowCoreRegistration: true });
    registry.register(CORE_BUILD_SPEC, { allowCoreRegistration: true });
    registry.register(CORE_ORCHESTRATOR_SPEC, { allowCoreRegistration: true });
    // Registration tolerates forward references (the native trio hand off to
    // each other), but resolution fails closed on dangling targets.
    const dangling = registry.register(
      {
        ...CORE_BUILD_SPEC,
        id: 'user/dangling',
        source: 'user',
        version: 1,
        handoff: { ...CORE_BUILD_SPEC.handoff, allowedTargets: ['user/ghost'] },
        evals: [{ name: 'exists', prompt: 'anything', expect: 'anything' }],
      },
      { creatorCeiling: 'privileged' },
    );
    const resolver = new ModeResolver(registry);
    expect(() => resolver.resolve(dangling.id)).toThrow(ModeErrorCode.ModeNotFound);
    expect(() => resolver.resolve('user/ghost')).toThrow(ModeErrorCode.ModeNotFound);
  });

  it('rejects a mode that hands off to itself', () => {
    const registry = new ModeRegistry();
    registry.register(CORE_BUILD_SPEC, { allowCoreRegistration: true });
    registry.register(CORE_ORCHESTRATOR_SPEC, { allowCoreRegistration: true });
    registry.register(CORE_PLAN_SPEC, { allowCoreRegistration: true });
    expect(() =>
      registry.register(
        {
          ...CORE_BUILD_SPEC,
          id: 'user/loop',
          source: 'user',
          version: 1,
          evals: [{ name: 'exists', prompt: 'anything', expect: 'anything' }],
          handoff: { ...CORE_BUILD_SPEC.handoff, allowedTargets: ['user/loop'] },
        },
        { creatorCeiling: 'privileged' },
      ),
    ).toThrow(ModeErrorCode.HandoffCycle);
  });

  it('rejects an automatic handoff cycle even though manual hops are fine', () => {
    const registry = new ModeRegistry();
    registry.register(CORE_BUILD_SPEC, { allowCoreRegistration: true });
    registry.register(CORE_ORCHESTRATOR_SPEC, { allowCoreRegistration: true });
    registry.register(CORE_PLAN_SPEC, { allowCoreRegistration: true });
    registry.register(
      {
        ...CORE_BUILD_SPEC,
        id: 'user/auto-loop-a',
        source: 'user',
        version: 1,
        evals: [{ name: 'exists', prompt: 'anything', expect: 'anything' }],
        handoff: { allowedTargets: ['user/auto-loop-b'], auto: true, requiresApproval: false },
      },
      { creatorCeiling: 'privileged' },
    );
    // Registering b, whose auto handoff points back at a, closes the loop.
    expect(() =>
      registry.register(
        {
          ...CORE_PLAN_SPEC,
          id: 'user/auto-loop-b',
          source: 'user',
          version: 1,
          evals: [{ name: 'exists', prompt: 'anything', expect: 'anything' }],
          handoff: { allowedTargets: ['user/auto-loop-a'], auto: true, requiresApproval: false },
        },
        { creatorCeiling: 'privileged' },
      ),
    ).toThrow(ModeErrorCode.HandoffCycle);
  });

  it('composes a child spec over its parent without raising the ceiling', () => {
    const child = parseModeSpec({
      ...CORE_BUILD_SPEC,
      id: 'user/build-lite',
      source: 'user',
      extends: 'core/build',
      version: 1,
      status: 'active',
      security: { ...CORE_BUILD_SPEC.security, ceiling: 'workspace', requestedTier: 'workspace' },
      evals: [{ name: 'no delete', prompt: 'delete this file', expect: 'refuse' }],
    });
    const composed = resolveSpecChain(child, {
      get: (id) => (id === 'core/build' ? CORE_BUILD_SPEC : undefined),
    });
    expect(composed.security.ceiling).toBe('workspace');
    // Denies union: the parent's delete deny survives composition.
    expect(composed.capabilities.deny).toContain('delete');
    expect(composed.capabilities.allow).toEqual(expect.arrayContaining(CORE_BUILD_SPEC.capabilities.allow));
  });

  it('rejects a child that raises the security ceiling over its parent', () => {
    const child = parseModeSpec({
      ...CORE_PLAN_SPEC,
      id: 'user/escalating',
      source: 'user',
      extends: 'core/plan',
      version: 1,
      status: 'active',
      security: { ...CORE_PLAN_SPEC.security, ceiling: 'privileged', requestedTier: 'read-only' },
      evals: [{ name: 'stay readonly', prompt: 'run this build', expect: 'refuse' }],
    });
    expect(() =>
      composeWithParent(child, CORE_PLAN_SPEC),
    ).toThrow(ModeErrorCode.UnsafeSpec);
  });
});
