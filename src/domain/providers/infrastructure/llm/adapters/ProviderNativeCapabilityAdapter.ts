import {
  type ProviderNativeCapability,
  type ProviderNativeCapabilityEntry,
  type ProviderNativeExecutionMode,
} from '../../../../../contracts/provider/ProviderNativeCapabilityContract.js';

export interface IProviderNativeCapabilityAdapter {
  readonly adapterName: string;
  readonly providerFamilies: readonly string[];
  readonly aliases?: readonly string[];
  supports(capability: ProviderNativeCapability): boolean;
  resolveEntry(
    providerFamily: string,
    capability: ProviderNativeCapability,
    executionMode?: ProviderNativeExecutionMode,
  ): ProviderNativeCapabilityEntry | null;
}

export class ProviderNativeCapabilityAdapterRegistry {
  private readonly adapters: IProviderNativeCapabilityAdapter[] = [];
  private readonly aliasMap = new Map<string, string>();
  private fallbackAdapter: IProviderNativeCapabilityAdapter | null = null;

  public register(adapter: IProviderNativeCapabilityAdapter): void {
    this.adapters.push(adapter);
    if (adapter.aliases) {
      for (const alias of adapter.aliases) {
        this.aliasMap.set(alias.toLowerCase(), adapter.providerFamilies[0]);
      }
    }
  }

  public registerAlias(alias: string, canonicalFamily: string): void {
    this.aliasMap.set(alias.toLowerCase(), canonicalFamily.toLowerCase());
  }

  public registerFallback(adapter: IProviderNativeCapabilityAdapter): void {
    this.fallbackAdapter = adapter;
  }

  public resolveFamily(providerName: string): string {
    const normalized = providerName.trim().toLowerCase();
    if (!normalized) return 'unknown';
    const aliasMatch = this.aliasMap.get(normalized);
    if (aliasMatch) return aliasMatch;
    return normalized;
  }

  public resolveEntry(
    providerFamily: string,
    capability: ProviderNativeCapability,
    executionMode?: ProviderNativeExecutionMode,
  ): ProviderNativeCapabilityEntry | null {
    for (const adapter of this.adapters) {
      if ((adapter.providerFamilies.includes(providerFamily) || adapter.providerFamilies.includes('*')) && adapter.supports(capability)) {
        const entry = adapter.resolveEntry(providerFamily, capability, executionMode);
        if (entry) return entry;
      }
    }
    if (this.fallbackAdapter && this.fallbackAdapter.supports(capability)) {
      const fallbackEntry = this.fallbackAdapter.resolveEntry(providerFamily, capability, executionMode);
      if (fallbackEntry) return fallbackEntry;
    }
    return null;
  }
}
