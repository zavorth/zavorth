import type {
  ProviderCapabilityManifestPort,
  ProviderCapabilityRegistryPort,
} from '../../../domain/providers/domain/CapabilityPorts.js';

/**
 * Standalone capability registry behind the domain port.
 * Families and aliases are registered explicitly. Unknown names pass
 * through unchanged so discovery stays data-driven.
 */
export class ManifestCapabilityRegistryAdapter implements ProviderCapabilityRegistryPort {
  private readonly manifests: ProviderCapabilityManifestPort[] = [];
  private readonly aliasMap = new Map<string, string>();
  private fallback: ProviderCapabilityManifestPort | null = null;

  public register(manifest: ProviderCapabilityManifestPort): void {
    this.manifests.push(manifest);
  }

  public registerAlias(alias: string, canonicalFamily: string): void {
    this.aliasMap.set(alias.toLowerCase(), canonicalFamily.toLowerCase());
  }

  public registerFallback(manifest: ProviderCapabilityManifestPort): void {
    this.fallback = manifest;
  }

  public resolveFamily(providerName: string): string {
    const normalized = providerName.trim().toLowerCase();
    if (!normalized) return 'unknown';
    const alias = this.aliasMap.get(normalized);
    if (alias) return alias;
    return normalized;
  }

  public findManifest(providerFamily: string): ProviderCapabilityManifestPort | null {
    for (const manifest of this.manifests) {
      if (manifest.providerFamilies.includes(providerFamily)) {
        return manifest;
      }
    }
    return this.fallback;
  }
}
