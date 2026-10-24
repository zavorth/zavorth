import {
  StudioSurfaceRegistry,
  StudioSurfaceRegistryError,
} from '../../../src/domain/studio/application/StudioSurfaceRegistry.js';
import type { StudioSurfaceModulePort } from '../../../src/domain/studio/application/StudioSurfaceModulePort.js';

function createSurface(overrides: Partial<StudioSurfaceModulePort> = {}): StudioSurfaceModulePort {
  return {
    descriptor: {
      moduleId: 'artifact.doc',
      displayNameKey: 'studio.surface.document',
      version: 1,
      contentTypes: ['artifact.doc'],
      capabilities: ['open', 'agent-context', 'proposal', 'proposal-review'],
    },
    open: jest.fn(),
    resolveAgentContext: jest.fn(),
    validateOperation: jest.fn(),
    createReviewModel: jest.fn(),
    applyProposal: jest.fn(),
    ...overrides,
  };
}

describe('StudioSurfaceRegistry', () => {
  it('registers declared content types and returns a stable ordered descriptor list', () => {
    const registry = new StudioSurfaceRegistry();
    registry.register(createSurface());

    expect(registry.require('artifact.doc').descriptor.moduleId).toBe('artifact.doc');
    expect(registry.list()).toHaveLength(1);
    expect(Object.isFrozen(registry.list()[0]?.contentTypes)).toBe(true);
  });

  it('rejects duplicate module ids and duplicate content type ownership', () => {
    const registry = new StudioSurfaceRegistry();
    registry.register(createSurface());
    expect(() => registry.register(createSurface())).toThrow(expect.objectContaining({ code: 'DUPLICATE_MODULE' }));

    expect(() => registry.register(createSurface({
      descriptor: {
        moduleId: 'another.doc', displayNameKey: 'studio.surface.another', version: 1,
        contentTypes: ['artifact.doc'], capabilities: ['open'],
      },
      resolveAgentContext: undefined,
      validateOperation: undefined,
      createReviewModel: undefined,
    }))).toThrow(expect.objectContaining({ code: 'CONTENT_TYPE_ALREADY_REGISTERED' }));
  });

  it('rejects a capability whose handler is absent and does not add the module', () => {
    const registry = new StudioSurfaceRegistry();
    expect(() => registry.register(createSurface({ resolveAgentContext: undefined }))).toThrow(
      expect.objectContaining({ code: 'CAPABILITY_HANDLER_MISSING', capability: 'agent-context' }),
    );
    expect(registry.list()).toHaveLength(0);
  });

  it('returns typed failures for unknown formats and unsupported capabilities', () => {
    const registry = new StudioSurfaceRegistry();
    registry.register(createSurface({
      descriptor: {
        moduleId: 'artifact.doc', displayNameKey: 'studio.surface.document', version: 1,
        contentTypes: ['artifact.doc'], capabilities: ['open'],
      },
      resolveAgentContext: undefined,
      validateOperation: undefined,
      createReviewModel: undefined,
    }));

    expect(() => registry.require('artifact.unknown')).toThrow(
      expect.objectContaining({ code: 'SURFACE_NOT_FOUND' }),
    );
    try {
      registry.requireCapability('artifact.doc', 'agent-context');
      fail('Expected unsupported capability to throw.');
    } catch (error) {
      expect(error).toBeInstanceOf(StudioSurfaceRegistryError);
      expect(error).toMatchObject({ code: 'CAPABILITY_UNSUPPORTED' });
    }
  });
});
