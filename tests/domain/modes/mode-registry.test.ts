import { describe, expect, it } from '@jest/globals';
import {
  CORE_BUILD_SPEC,
  CORE_ORCHESTRATOR_SPEC,
  CORE_PLAN_SPEC,
  ModeErrorCode,
  ModeRegistry,
  ModeResolver,
  ModeSpecError,
} from '../../../src/domain/modes/index.js';

function freshRegistry(): ModeRegistry {
  const registry = new ModeRegistry();
  registry.register(CORE_BUILD_SPEC, { allowCoreRegistration: true });
  registry.register(CORE_ORCHESTRATOR_SPEC, { allowCoreRegistration: true });
  registry.register(CORE_PLAN_SPEC, { allowCoreRegistration: true });
  return registry;
}

describe('mode registry', () => {
  it('registers and lists active modes, newest version per id', () => {
    const registry = freshRegistry();
    const ids = registry.list().map((s) => s.id);
    expect(ids).toEqual(['core/build', 'core/orchestrator', 'core/plan']);
  });

  it('rejects duplicate id+version registration (VERSION_CONFLICT)', () => {
    const registry = freshRegistry();
    expect(() => registry.register(CORE_BUILD_SPEC, { allowCoreRegistration: true })).toThrow(
      ModeErrorCode.VersionConflict,
    );
  });

  it('refuses custom registration into core/* (MODE_ID_CONFLICT)', () => {
    const registry = freshRegistry();
    expect(() => registry.register(CORE_PLAN_SPEC)).toThrow(ModeErrorCode.ModeIdConflict);
  });

  it('keeps version history immutable and resolves pinned versions', () => {
    const registry = freshRegistry();
    registry.register(
      { ...CORE_BUILD_SPEC, version: 2, description: 'Implements, edits, tests, delivers (v2).' },
      { allowCoreRegistration: true },
    );
    expect(registry.get('core/build').version).toBe(2);
    expect(registry.get('core/build', 1).version).toBe(1);
    expect(() => registry.get('core/build', 7)).toThrow(ModeErrorCode.VersionConflict);
  });

  it('hides non-active modes from the catalog but still resolves pinned ones', () => {
    const registry = freshRegistry();
    registry.register(
      { ...CORE_ORCHESTRATOR_SPEC, id: 'user/retired', source: 'user', version: 1, status: 'disabled', evals: [{ name: 'e', prompt: 'p', expect: 'x' }] },
      { creatorCeiling: 'privileged' },
    );
    expect(registry.list().map((s) => s.id)).not.toContain('user/retired');
    const resolver = new ModeResolver(registry);
    expect(() => resolver.resolve('user/retired')).toThrow(ModeErrorCode.ModeDisabled);
  });

  it('fails with MODE_NOT_FOUND for unknown ids', () => {
    const registry = freshRegistry();
    expect(() => registry.get('user/ghost')).toThrow(ModeErrorCode.ModeNotFound);
  });

  it('propagates validation failures with the reserved code', () => {
    const registry = freshRegistry();
    const broken = { ...CORE_PLAN_SPEC, id: 'user/broken', source: 'user', version: 1, capabilities: { allow: [], deny: [] } };
    try {
      registry.register(broken, { creatorCeiling: 'privileged' });
      throw new Error('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ModeSpecError);
      expect((error as ModeSpecError).code).toBe(ModeErrorCode.InvalidSpec);
    }
  });
});
