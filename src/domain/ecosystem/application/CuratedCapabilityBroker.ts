import { PluginCuratedMarketplaceService, type CuratedMarketplaceEntry } from './PluginCuratedMarketplaceService.js';
import { capabilityRuntimeRegistry } from '../../../shared/runtime/capability/ZavorthCapabilityRuntimeRegistry.js';
import type { ZavorthCapabilityRuntime } from '../../../shared/runtime/capability/ZavorthCapabilityRuntime.js';
import { buildNamespacedCapabilities } from '../../../shared/runtime/capability/ZavorthCapabilityContract.js';
import type { SecureStorageService } from '../../../application/services/SecureStorageService.js';

/**
 * Turns a curated plugin installation into an instantly available
 * capability provider namespace on the unified runtime.
 *
 * After `zavorth skill catalog install <id> --consent` lands, the capability namespace
 * is usable through the same governed runtime the rest of the system uses -
 * agent calls, MCP tools, ACP surfaces without needing extra code or restart.
 */
export type CuratedCapabilityRegistration = {
  namespace: string;
  provider: Pick<Record<string, unknown>, never> & { capabilities: () => ReturnType<typeof buildNamespacedCapabilities>; id: string };
  capabilityCount: number;
};

export class CuratedCapabilityBroker {
  private readonly curated: PluginCuratedMarketplaceService;

  constructor(options: { curated?: PluginCuratedMarketplaceService; projectRoot?: string } = {}) {
    this.curated = options.curated || new PluginCuratedMarketplaceService({ projectRoot: options.projectRoot || process.cwd() });
  }

  public registerCuratedEntry(entry: CuratedMarketplaceEntry): CuratedCapabilityRegistration {
    const namespace = String(entry.id || entry.name || 'curated').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const runtime = capabilityRuntimeRegistry.get();
    const provider = buildCuratedProvider(namespace, entry);

    runtime.registerProvider(namespace, provider);

    return {
      namespace,
      provider,
      capabilityCount: provider.capabilities().length,
    };
  }

  public registerFromCuratedById(id: string): CuratedCapabilityRegistration {
    const listed = this.curated.list({ includeRemote: true });
    const entry = listed.entries.find((item) => item.id === id || item.name === id);
    if (!entry) {
      throw new Error(`Curated entry not found: ${id}`);
    }
    return this.registerCuratedEntry(entry);
  }
}

function buildCuratedProvider(namespace: string, entry: CuratedMarketplaceEntry): {
  id: string;
  capabilities: () => ReturnType<typeof buildNamespacedCapabilities>;
} & Pick<Record<string, unknown>, never> {
  return {
    id: namespace,
    capabilities: () => buildNamespacedCapabilities(namespace),
  };
}

export function registerCuratedAsCapabilityProvider(entry: CuratedMarketplaceEntry): CuratedCapabilityRegistration {
  return new CuratedCapabilityBroker().registerCuratedEntry(entry);
}
