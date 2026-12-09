import type {
  MarketplaceItem,
  MarketplaceOperations,
  CustomItemPayload,
  ToolPermissionState,
} from '@zavorth/ui';
import { desktopBridge } from '../bridge/DesktopBridge';
import {
  $channelsStore,
  getChannelPlugins,
  toggleChannelInstall,
  updateChannelConfig,
} from '../channels/ChannelsBus';
import {
  ZAVORTH_BUILTIN_PLUGINS,
  ZAVORTH_BUILTIN_SKILLS,
} from './ZavorthBuiltinCatalog';

const MARKETPLACE_STATE_KEY = 'zavorth:desktop:marketplace:state:v1';

interface LocalMarketplaceState {
  readonly pluginStates: Readonly<Record<string, boolean>>;
  readonly skillStates: Readonly<Record<string, boolean>>;
  readonly customItems: readonly MarketplaceItem[];
  readonly toolPermissions: Readonly<Record<string, Readonly<Record<string, ToolPermissionState>>>>;
}

function readLocalState(): LocalMarketplaceState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { pluginStates: {}, skillStates: {}, customItems: [], toolPermissions: {} };
  }
  try {
    const raw = window.localStorage.getItem(MARKETPLACE_STATE_KEY);
    if (!raw) return { pluginStates: {}, skillStates: {}, customItems: [], toolPermissions: {} };
    const parsed = JSON.parse(raw) as Partial<LocalMarketplaceState>;
    return {
      pluginStates: parsed.pluginStates ?? {},
      skillStates: parsed.skillStates ?? {},
      customItems: Array.isArray(parsed.customItems) ? parsed.customItems : [],
      toolPermissions: parsed.toolPermissions ?? {},
    };
  } catch {
    return { pluginStates: {}, skillStates: {}, customItems: [], toolPermissions: {} };
  }
}

function writeLocalState(next: LocalMarketplaceState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(MARKETPLACE_STATE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors in restricted frames
  }
}

function resolveGatewayHttpBase(): string {
  try {
    const w = window as unknown as { __ZAVORTH_GATEWAY_URL__?: string };
    const explicit = String(w.__ZAVORTH_GATEWAY_URL__ || '').trim();
    if (explicit) {
      return new URL(explicit.replace(/^ws/, 'http')).origin;
    }
  } catch {
    // Ignore invalid URL
  }
  return 'http://127.0.0.1:20128';
}

function resolveGatewayToken(): string {
  try {
    const w = window as unknown as { __ZAVORTH_SESSION_TOKEN__?: string };
    return String(w.__ZAVORTH_SESSION_TOKEN__ || '').trim();
  } catch {
    return '';
  }
}

async function fetchGatewayJson<T>(endpointPath: string, init?: RequestInit): Promise<T | null> {
  if (typeof fetch === 'undefined') return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 750);
  try {
    const token = resolveGatewayToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(`${resolveGatewayHttpBase()}${endpointPath}`, {
      ...init,
      signal: controller.signal,
      headers: {
        ...headers,
        ...(init?.headers as Record<string, string> | undefined),
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function mergeById(
  primary: readonly MarketplaceItem[],
  secondary: readonly MarketplaceItem[],
  stateOverrides: Readonly<Record<string, boolean>>,
): readonly MarketplaceItem[] {
  const secondaryById = new Map<string, MarketplaceItem>();
  for (const item of secondary) secondaryById.set(item.id, item);

  const seen = new Set<string>();
  const merged: MarketplaceItem[] = [];

  for (const item of primary) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const meta = secondaryById.get(item.id);
    const enriched: MarketplaceItem = meta
      ? {
          ...meta,
          ...item,
          instructions: item.instructions || meta.instructions,
          command: item.command || meta.command,
          endpointUrl: item.endpointUrl || meta.endpointUrl,
          version: item.version || meta.version,
        }
      : item;
    const override = stateOverrides[enriched.id];
    merged.push(override !== undefined ? { ...enriched, installed: override } : enriched);
  }

  for (const item of secondary) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const override = stateOverrides[item.id];
    merged.push(override !== undefined ? { ...item, installed: override } : item);
  }

  return merged;
}

export const desktopMarketplaceOperations: MarketplaceOperations = {
  listPlugins: async (): Promise<readonly MarketplaceItem[]> => {
    const localState = readLocalState();
    const channelPlugins = getChannelPlugins();
    const channelIdsSet = new Set(channelPlugins.map((c) => c.id));
    const customPlugins = localState.customItems.filter((item) => item.category !== 'skills');

    let hostPlugins: readonly MarketplaceItem[] = [];
    if (desktopBridge.isElectron) {
      try {
        const items = await desktopBridge.marketplaceListPlugins();
        if (Array.isArray(items)) {
          hostPlugins = items as readonly MarketplaceItem[];
        }
      } catch {
        hostPlugins = [];
      }
    } else {
      const remote = await fetchGatewayJson<{
        plugins?: Array<{
          id: string;
          name: string;
          description: string;
          installed?: boolean;
          enabled?: boolean;
          version?: string;
          tags?: string[];
        }>;
        mcpServers?: Array<{ name: string; command?: string; enabled?: boolean; connected?: boolean; description?: string }>;
        mcpCatalog?: Array<{ id?: string; name: string; description?: string; category?: string }>;
      }>('/api/marketplace/plugins');
      if (remote) {
        const remoteItems: MarketplaceItem[] = [];
        const seenRemote = new Set<string>();
        for (const p of remote.plugins || []) {
          seenRemote.add(p.id);
          remoteItems.push({
            id: p.id,
            name: p.name,
            description: p.description,
            installed: Boolean(p.installed && p.enabled !== false),
            author: 'Zavorth',
            version: p.version,
            section: 'infrastructure',
            brandIcon: p.id,
            capabilities: Array.isArray(p.tags) ? p.tags : ['Plugin'],
            category: 'plugins',
          });
        }
        for (const m of remote.mcpServers || []) {
          seenRemote.add(m.name);
          remoteItems.push({
            id: m.name,
            name: m.name,
            description: m.description || `MCP Server (${m.command || 'stdio'})`,
            installed: Boolean(m.enabled ?? m.connected ?? true),
            author: 'Zavorth',
            section: 'infrastructure',
            brandIcon: m.name,
            capabilities: ['MCP', 'Bridge'],
            category: 'plugins',
          });
        }
        for (const c of remote.mcpCatalog || []) {
          const cid = c.id || c.name;
          if (seenRemote.has(cid)) continue;
          seenRemote.add(cid);
          remoteItems.push({
            id: cid,
            name: c.name,
            description: c.description || 'MCP Bridge Integration',
            installed: false,
            author: 'Zavorth',
            section: 'infrastructure',
            brandIcon: cid,
            capabilities: ['MCP', c.category || 'Bridge'],
            category: 'plugins',
          });
        }
        hostPlugins = remoteItems;
      }
    }

    const nonChannelHost = mergeById(
      [...hostPlugins, ...customPlugins],
      ZAVORTH_BUILTIN_PLUGINS,
      localState.pluginStates,
    ).filter((p) => !channelIdsSet.has(p.id));

    return [...channelPlugins, ...nonChannelHost];
  },

  listSkills: async (): Promise<readonly MarketplaceItem[]> => {
    const localState = readLocalState();
    const customSkills = localState.customItems.filter((item) => item.category === 'skills');

    let hostSkills: readonly MarketplaceItem[] = [];
    if (desktopBridge.isElectron) {
      try {
        const items = await desktopBridge.marketplaceListSkills();
        if (Array.isArray(items)) {
          hostSkills = items as readonly MarketplaceItem[];
        }
      } catch {
        hostSkills = [];
      }
    } else {
      const remote = await fetchGatewayJson<{
        entries?: Array<{
          id: string;
          name: string;
          displayName?: string | null;
          description?: string;
          bundleTags?: string[];
        }>;
        disabledSkills?: string[];
      }>('/api/marketplace/skills');
      if (remote && Array.isArray(remote.entries)) {
        const disabled = new Set(remote.disabledSkills || []);
        hostSkills = remote.entries.map((entry): MarketplaceItem => ({
          id: entry.id,
          name: entry.displayName || entry.name,
          description: entry.description || '',
          installed: !disabled.has(entry.id) && !disabled.has(entry.name),
          author: 'Zavorth',
          section: 'core',
          filterGroup: 'system',
          brandIcon: entry.name,
          capabilities:
            Array.isArray(entry.bundleTags) && entry.bundleTags.length > 0 ? entry.bundleTags : ['Skill'],
          category: 'skills',
        }));
      }
    }

    return mergeById(
      [...hostSkills, ...customSkills],
      ZAVORTH_BUILTIN_SKILLS,
      localState.skillStates,
    );
  },

  togglePluginInstall: async (item: MarketplaceItem, nextState: boolean): Promise<boolean> => {
    try {
      const localState = readLocalState();
      writeLocalState({
        ...localState,
        pluginStates: { ...localState.pluginStates, [item.id]: nextState },
      });

      if (item.section === 'channels' || item.id.startsWith('channel-')) {
        await toggleChannelInstall(item.id, nextState);
      }

      if (desktopBridge.isElectron) {
        await desktopBridge.marketplaceTogglePlugin({
          id: item.id,
          name: item.name,
          enable: nextState,
          category: 'plugins',
        });
      } else {
        await fetchGatewayJson('/api/marketplace/plugins/toggle', {
          method: 'POST',
          body: JSON.stringify({ id: item.id, name: item.name, installed: nextState, enable: nextState }),
        });
      }

      return true;
    } catch (err) {
      console.error(`[MarketplaceBus] Error toggling plugin ${item.id}:`, err);
      return false;
    }
  },

  toggleSkillInstall: async (item: MarketplaceItem, nextState: boolean): Promise<boolean> => {
    try {
      const localState = readLocalState();
      writeLocalState({
        ...localState,
        skillStates: { ...localState.skillStates, [item.id]: nextState },
      });

      if (desktopBridge.isElectron) {
        const result = await desktopBridge.marketplaceToggleSkill({
          id: item.id,
          name: item.name,
          enable: nextState,
          category: 'skills',
        });
        return result.success;
      }

      await fetchGatewayJson('/api/marketplace/skills/toggle', {
        method: 'POST',
        body: JSON.stringify({ id: item.id, name: item.name, installed: nextState, enable: nextState }),
      });
      return true;
    } catch (err) {
      console.error(`[MarketplaceBus] Error toggling skill ${item.id}:`, err);
      return false;
    }
  },

  addCustomItem: async (payload: CustomItemPayload): Promise<boolean> => {
    try {
      const slug =
        payload.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || `custom-${Date.now()}`;
      const newItem: MarketplaceItem = {
        id: `custom-${payload.type}-${slug}`,
        name: payload.name,
        description: payload.description || 'Custom extension',
        installed: true,
        author: 'Zavorth',
        section: payload.type === 'skill' ? 'core' : 'infrastructure',
        filterGroup: payload.type === 'skill' ? 'personal' : undefined,
        brandIcon: payload.name,
        capabilities: [payload.type.toUpperCase()],
        category: payload.type === 'skill' ? 'skills' : 'plugins',
        endpointUrl: payload.command || undefined,
      };
      const localState = readLocalState();
      writeLocalState({
        ...localState,
        customItems: [...localState.customItems.filter((i) => i.id !== newItem.id), newItem],
      });

      if (desktopBridge.isElectron) {
        const result = await desktopBridge.marketplaceAddCustom({
          type: payload.type,
          name: payload.name,
          description: payload.description,
          command: payload.command,
        });
        return result.success;
      }

      await fetchGatewayJson('/api/marketplace/custom', {
        method: 'POST',
        body: JSON.stringify({
          name: payload.name,
          description: payload.description,
          kind: payload.type,
          commandOrSource: payload.command,
          transport: payload.transport,
          url: payload.url,
          args: payload.args,
          env: payload.env,
          confirmRisk: payload.confirmRisk,
        }),
      });
      return true;
    } catch (err) {
      console.error('[MarketplaceBus] Error adding custom item:', err);
      return false;
    }
  },

  listToolPermissions: async () => {
    const localPerms = readLocalState().toolPermissions;
    try {
      if (desktopBridge.isElectron) {
        const remote = await desktopBridge.marketplaceListToolPermissions();
        return { ...localPerms, ...remote };
      }
      const remote = await fetchGatewayJson<{
        permissions?: Readonly<Record<string, Readonly<Record<string, ToolPermissionState>>>>;
      }>('/api/marketplace/tool-permissions');
      return { ...localPerms, ...(remote?.permissions ?? {}) };
    } catch {
      return localPerms;
    }
  },

  updateToolPermission: async (
    itemId: string,
    toolId: string,
    permission: ToolPermissionState,
  ): Promise<boolean> => {
    try {
      const localState = readLocalState();
      writeLocalState({
        ...localState,
        toolPermissions: {
          ...localState.toolPermissions,
          [itemId]: { ...(localState.toolPermissions[itemId] ?? {}), [toolId]: permission },
        },
      });

      if (desktopBridge.isElectron) {
        const result = await desktopBridge.marketplaceSetToolPermission({
          itemId,
          toolId,
          state: permission,
        });
        return result.success;
      }

      await fetchGatewayJson('/api/marketplace/tool-permissions', {
        method: 'POST',
        body: JSON.stringify({ itemId, toolId, state: permission }),
      });
      return true;
    } catch (err) {
      console.error(`[MarketplaceBus] Error updating tool permission ${itemId}:${toolId}:`, err);
      return false;
    }
  },

  getConnectorConfig: async (item: MarketplaceItem): Promise<Readonly<Record<string, string>>> => {
    const channelId = item.id.replace(/^channel-/, '') as keyof ReturnType<typeof $channelsStore.get>;
    const record = $channelsStore.get()[channelId];
    if (!record?.config) return {};
    const out: Record<string, string> = {};
    if (record.config.botToken) out.botToken = record.config.botToken;
    if (record.config.webhookUrl) out.webhookUrl = record.config.webhookUrl;
    if (record.config.apiKey) out.apiKey = record.config.apiKey;
    return out;
  },

  saveConnectorConfig: async (
    item: MarketplaceItem,
    config: Readonly<Record<string, string>>,
  ): Promise<boolean> => {
    try {
      const channelId = item.id.replace(/^channel-/, '') as keyof ReturnType<typeof $channelsStore.get>;
      updateChannelConfig(channelId, {
        botToken: config.botToken,
        webhookUrl: config.webhookUrl,
        apiKey: config.apiKey,
      });
      return true;
    } catch {
      return false;
    }
  },

  testSkill: async (skill: MarketplaceItem): Promise<{ ok: boolean; message?: string }> => {
    try {
      window.dispatchEvent(
        new CustomEvent('zavorth:prefill-composer', {
          detail: {
            text: `Run a quick test of the "${skill.name}" (${skill.id}) skill and show a verification summary.`,
            switchToChat: true,
          },
        }),
      );
      return {
        ok: true,
        message: `Skill "${skill.name}" test prepared in chat.`,
      };
    } catch {
      return { ok: false, message: 'Could not prepare the skill test.' };
    }
  },

  listSkillLocks: async (): Promise<Readonly<Record<string, boolean>>> => {
    try {
      const res = await fetchGatewayJson<{ ok?: boolean; locks?: Record<string, boolean> }>(
        '/api/marketplace/skills/locks',
      );
      return res?.locks ?? {};
    } catch {
      return {};
    }
  },

  toggleSkillLock: async (skillId: string, locked: boolean): Promise<boolean> => {
    try {
      await fetchGatewayJson('/api/marketplace/skills/lock', {
        method: 'POST',
        body: JSON.stringify({ skillId, locked }),
      });
      return true;
    } catch {
      return false;
    }
  },

  saveSkillContent: async (
    skillId: string,
    content: string,
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetchGatewayJson<{ ok?: boolean; error?: string }>(
        '/api/marketplace/skills/save',
        {
          method: 'POST',
          body: JSON.stringify({ skillId, content }),
        },
      );
      if (res && res.ok === false) {
        return { ok: false, error: res.error || 'Could not save SKILL.md.' };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Local Gateway unavailable to save SKILL.md.' };
    }
  },
};
