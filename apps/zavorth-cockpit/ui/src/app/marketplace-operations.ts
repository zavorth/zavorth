import type { MarketplaceItem, MarketplaceOperations } from "@zavorth/ui";
import type { GatewayBrowserClient } from "../api/gateway.ts";

/**
 * The gateway client the dashboard talks to.
 *
 * The accessor returns `null` while the dashboard is not admitted; the
 * marketplace then shows an empty catalogue instead of inventing one.
 */
export type GatewayClientAccessor = () => GatewayBrowserClient | null;

type GatewayPluginEntry = {
  readonly id?: string;
  readonly name?: string;
  readonly description?: string;
  readonly version?: string;
  readonly author?: string;
  readonly installed?: boolean;
  readonly enabled?: boolean;
};

type GatewaySkillEntry = {
  readonly id?: string;
  readonly skillId?: string;
  readonly slug?: string;
  readonly name?: string;
  readonly description?: string;
  readonly version?: string;
  readonly author?: string;
  readonly revision?: string;
  readonly enabled?: boolean;
};

function readId(entry: GatewayPluginEntry | GatewaySkillEntry): string | undefined {
  const id = entry.id ?? ("skillId" in entry ? entry.skillId : undefined);
  return typeof id === "string" && id.length > 0 ? id : undefined;
}

function toPluginItem(entry: GatewayPluginEntry, installed: boolean): MarketplaceItem | null {
  const id = readId(entry);
  if (!id) {
    return null;
  }
  return {
    id,
    name: entry.name ?? id,
    category: "plugins",
    section: installed ? "installed" : "integrations",
    brandIcon: entry.name ?? id,
    description: entry.description ?? "",
    installed,
    ...(entry.version ? { version: entry.version } : {}),
    ...(entry.author ? { author: entry.author } : {}),
  };
}

function toSkillItem(entry: GatewaySkillEntry): MarketplaceItem | null {
  const id = readId(entry);
  if (!id) {
    return null;
  }
  return {
    id,
    name: entry.name ?? entry.slug ?? id,
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: entry.description ?? "",
    installed: entry.enabled !== false,
    ...(entry.version ? { version: entry.version } : {}),
    ...(entry.author ? { author: entry.author } : {}),
  };
}

/**
 * Builds the marketplace operations on top of the gateway.
 *
 * Every entry comes from the gateway's own registry: the installed plugins,
 * the published catalogue and the skill library. The dashboard never seeds a
 * catalogue of its own.
 */
export function createMarketplaceOperations(client: GatewayClientAccessor): MarketplaceOperations {
  const request = async <T,>(method: string, params: Record<string, unknown>): Promise<T | null> => {
    const gateway = client();
    if (!gateway) {
      return null;
    }
    try {
      return await gateway.request<T>(method, params);
    } catch (error) {
      console.warn(`[Marketplace] The gateway refused '${method}':`, error);
      return null;
    }
  };

  return {
    listPlugins: async (): Promise<readonly MarketplaceItem[]> => {
      const items = new Map<string, MarketplaceItem>();
      const installed = await request<{ plugins?: readonly GatewayPluginEntry[] }>("plugins.list", {});
      for (const entry of installed?.plugins ?? []) {
        const item = toPluginItem(entry, true);
        if (item) {
          items.set(item.id, item);
        }
      }
      const catalogue = await request<{ items?: readonly GatewayPluginEntry[] }>(
        "plugins.catalog.browse",
        { pageSize: 100 },
      );
      for (const entry of catalogue?.items ?? []) {
        const item = toPluginItem(entry, false);
        if (item && !items.has(item.id)) {
          items.set(item.id, item);
        }
      }
      return Array.from(items.values());
    },

    listSkills: async (): Promise<readonly MarketplaceItem[]> => {
      const library = await request<{ skills?: readonly GatewaySkillEntry[] }>(
        "skills.library.list",
        {},
      );
      const items: MarketplaceItem[] = [];
      for (const entry of library?.skills ?? []) {
        const item = toSkillItem(entry);
        if (item) {
          items.push(item);
        }
      }
      return items;
    },

    togglePluginInstall: async (item: MarketplaceItem, nextState: boolean): Promise<boolean> => {
      const result = await request<unknown>("plugins.setEnabled", {
        pluginId: item.id,
        enabled: nextState,
      });
      return result !== null;
    },

    toggleSkillInstall: async (item: MarketplaceItem, nextState: boolean): Promise<boolean> => {
      const revision = await resolveSkillRevision(client, item.id);
      if (!revision) {
        return false;
      }
      const result = await request<unknown>("skills.library.mutate", {
        skillId: item.id,
        expectedRevision: revision,
        action: nextState ? "enable" : "disable",
      });
      return result !== null;
    },
  };
}

/** Reads the revision the gateway published for a skill. */
async function resolveSkillRevision(
  client: GatewayClientAccessor,
  skillId: string,
): Promise<string | undefined> {
  const gateway = client();
  if (!gateway) {
    return undefined;
  }
  try {
    const library = await gateway.request<{ skills?: readonly GatewaySkillEntry[] }>(
      "skills.library.list",
      {},
    );
    const entry = library?.skills?.find((candidate) => readId(candidate) === skillId);
    return entry?.revision;
  } catch (error) {
    console.warn('[Marketplace] The gateway did not publish the skill library:', error);
    return undefined;
  }
}
