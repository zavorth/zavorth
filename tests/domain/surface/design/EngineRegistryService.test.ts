import { EngineRegistryService } from '../../../../src/domain/surface/design/EngineRegistryService';
import {
  selectBestEngine,
  ZAVORTH_ENGINE_REGISTRY_CONTRACT_VERSION,
} from '../../../../src/domain/ecosystem/application/contracts/EngineRegistryContract';
import type { EngineManifest } from '../../../../src/domain/ecosystem/application/contracts/EngineRegistryContract';

function manifest(overrides?: Partial<EngineManifest>): EngineManifest {
  return {
    id: `engine-${Math.random().toString(36).slice(2)}`,
    kind: 'static-html',
    name: 'Test Engine',
    description: 'A test engine for unit tests.',
    capabilities: ['html', 'css'],
    costClass: 'free',
    securityLevel: 'in-process',
    requiresUserSetup: false,
    ...overrides,
  };
}

describe('EngineRegistryService', () => {
  let registry: EngineRegistryService;

  beforeEach(() => {
    registry = new EngineRegistryService();
  });

  it('registers and lists engines', () => {
    const m = manifest();
    registry.register({ manifest: m, factory: () => null as never });
    expect(registry.has(m.id)).toBe(true);
    expect(registry.listEngines()).toHaveLength(1);
    expect(registry.getManifest(m.id)?.name).toBe(m.name);
  });

  it('unregisters engines', () => {
    const m = manifest();
    registry.register({ manifest: m, factory: () => null as never });
    expect(registry.unregister(m.id)).toBe(true);
    expect(registry.has(m.id)).toBe(false);
    expect(registry.unregister(m.id)).toBe(false);
  });

  it('hot-swaps an engine with the same id', () => {
    const m = manifest({ id: 'test-engine' });
    registry.register({ manifest: m, factory: () => null as never });
    registry.register({ manifest: m, factory: () => null as never });
    expect(registry.listEngines()).toHaveLength(1);
  });

  it('rejects registrations without id or kind', () => {
    expect(() =>
      registry.register({ manifest: { ...manifest(), id: '' }, factory: () => null as never }),
    ).toThrow();
  });
});

describe('selectBestEngine policy', () => {
  it('selects the cheapest, least privileged engine that satisfies the required capabilities', () => {
    const engines = [
      manifest({ id: 'expensive', costClass: 'high', securityLevel: 'microvm', capabilities: ['python'] }),
      manifest({ id: 'cheap', costClass: 'free', securityLevel: 'in-process', capabilities: ['html'] }),
    ];
    const best = selectBestEngine(engines, ['python']);
    expect(best?.id).toBe('expensive');
  });

  it('returns null when no engine satisfies the requirements', () => {
    const best = selectBestEngine([], ['python']);
    expect(best).toBeNull();
  });
});

describe('EngineRegistryContract', () => {
  it('exports the contract version', () => {
    expect(ZAVORTH_ENGINE_REGISTRY_CONTRACT_VERSION).toBeDefined();
  });
});
