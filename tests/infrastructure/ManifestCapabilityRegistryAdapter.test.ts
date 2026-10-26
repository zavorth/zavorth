import { ManifestCapabilityRegistryAdapter } from '../../src/shared/infrastructure/capability/ManifestCapabilityRegistryAdapter.js';

const GEMINI_MANIFEST = { adapterName: 'Gemini', providerFamilies: ['gemini'] as readonly string[] };
const FALLBACK_MANIFEST = { adapterName: 'Fallback', providerFamilies: ['*'] as readonly string[] };

describe('ManifestCapabilityRegistryAdapter', () => {
  it('resolves aliases and passes unknown names through', () => {
    const registry = new ManifestCapabilityRegistryAdapter();
    registry.registerAlias('google', 'gemini');
    expect(registry.resolveFamily('google')).toBe('gemini');
    expect(registry.resolveFamily('  Grok  ')).toBe('grok');
    expect(registry.resolveFamily('')).toBe('unknown');
  });

  it('finds manifests with fallback support', () => {
    const registry = new ManifestCapabilityRegistryAdapter();
    registry.register(GEMINI_MANIFEST);
    registry.registerFallback(FALLBACK_MANIFEST);
    expect(registry.findManifest('gemini')).toBe(GEMINI_MANIFEST);
    expect(registry.findManifest('unregistered-family')).toBe(FALLBACK_MANIFEST);
  });

  it('returns null without fallback', () => {
    const registry = new ManifestCapabilityRegistryAdapter();
    expect(registry.findManifest('gemini')).toBeNull();
  });
});
