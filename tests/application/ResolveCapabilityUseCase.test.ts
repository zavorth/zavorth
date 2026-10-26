import { ResolveCapabilityUseCase } from '../../src/domain/providers/application/ResolveCapabilityUseCase.js';
import { ManifestCapabilityRegistryAdapter } from '../../src/shared/infrastructure/capability/ManifestCapabilityRegistryAdapter.js';

const MANIFESTS = [{ adapterName: 'Gemini', providerFamilies: ['gemini'] as readonly string[] }];

describe('ResolveCapabilityUseCase', () => {
  it('resolves aliases to manifests without branching', () => {
    const registry = new ManifestCapabilityRegistryAdapter();
    registry.registerAlias('google', 'gemini');
    const useCase = new ResolveCapabilityUseCase({ registry, manifests: MANIFESTS });
    expect(useCase.resolve('google')).toEqual({ providerName: 'google', family: 'gemini', manifestName: 'Gemini' });
  });

  it('reports unknown families honestly', () => {
    const useCase = new ResolveCapabilityUseCase({
      registry: new ManifestCapabilityRegistryAdapter(),
      manifests: MANIFESTS,
    });
    expect(useCase.resolve('sub rosa llm')).toEqual({
      providerName: 'sub rosa llm',
      family: 'sub rosa llm',
      manifestName: null,
    });
  });
});
