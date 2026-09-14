import type {
  ProviderCapabilityManifestPort,
  ProviderCapabilityRegistryPort,
} from '../domain/CapabilityPorts.js';

export type ResolvedProviderCapability = {
  providerName: string;
  family: string;
  manifestName: string | null;
};

type ResolveCapabilityRuntime = {
  registry: ProviderCapabilityRegistryPort;
  manifests: readonly ProviderCapabilityManifestPort[];
};

/** Data-driven family resolution and manifest lookup. No family-name branching. */
export class ResolveCapabilityUseCase {
  private readonly registry: ProviderCapabilityRegistryPort;
  private readonly manifests: readonly ProviderCapabilityManifestPort[];

  constructor(runtime: ResolveCapabilityRuntime) {
    this.registry = runtime.registry;
    this.manifests = runtime.manifests;
  }

  public resolve(providerName: string): ResolvedProviderCapability {
    const family = this.registry.resolveFamily(providerName);
    const manifest = this.manifests.find((entry) => entry.providerFamilies.includes(family)) || null;
    return {
      providerName: providerName.trim().toLowerCase() || 'unknown',
      family,
      manifestName: manifest ? manifest.adapterName : null,
    };
  }
}
