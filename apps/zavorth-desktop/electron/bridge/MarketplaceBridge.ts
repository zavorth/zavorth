import { ipcMain, type BrowserWindow } from 'electron';
import {
  IPC_CHANNELS,
  type MarketplaceItemPayload,
  type MarketplaceTogglePayload,
  type MarketplaceAddCustomPayload,
  type MarketplaceOperationResult,
} from './IpcContracts.js';
import { gatewayStreamBridge } from './GatewayStreamBridge.js';

/** A plugin entry as the Gateway publishes it. */
type GatewayPluginEntry = {
  readonly id?: string;
  readonly name?: string;
  readonly description?: string;
  readonly version?: string;
  readonly author?: string;
};

type GatewayPluginsListResult = {
  readonly plugins?: readonly GatewayPluginEntry[];
};

type GatewayPluginsCatalogResult = {
  readonly items?: readonly GatewayPluginEntry[];
};

/** A skill entry as the Gateway library publishes it. */
type GatewaySkillEntry = {
  readonly id?: string;
  readonly skillId?: string;
  readonly slug?: string;
  readonly name?: string;
  readonly description?: string;
  readonly version?: string;
  readonly author?: string;
  readonly revision?: string;
};

type GatewaySkillsLibraryResult = {
  readonly skills?: readonly GatewaySkillEntry[];
  readonly items?: readonly GatewaySkillEntry[];
};

/** Reads the identifier a Gateway entry is addressed by. */
function readEntryId(entry: GatewayPluginEntry | GatewaySkillEntry): string | undefined {
  const id = entry.id ?? ('skillId' in entry ? entry.skillId : undefined);
  return typeof id === 'string' && id.length > 0 ? id : undefined;
}

export class MarketplaceBridge {
  /** The revision the Gateway published for every skill it listed. */
  private readonly skillRevisions = new Map<string, string>();

  /**
   * Lists the plugins the Gateway knows about.
   *
   * The Gateway owns the plugin registry. The desktop reads the installed
   * plugins and the catalogue it publishes, and adds nothing of its own.
   */
  public async listPlugins(): Promise<readonly MarketplaceItemPayload[]> {
    if (!gatewayStreamBridge.getStatus().connected) {
      return [];
    }
    const items = new Map<string, MarketplaceItemPayload>();

    try {
      const installed = await gatewayStreamBridge.request<GatewayPluginsListResult>(
        'plugins.list',
        {},
        10_000,
      );
      for (const plugin of installed.plugins ?? []) {
        const id = readEntryId(plugin);
        if (!id) {
          continue;
        }
        items.set(id, {
          id,
          name: plugin.name ?? id,
          category: 'plugins',
          section: 'installed',
          brandIcon: plugin.name ?? id,
          description: plugin.description ?? '',
          installed: true,
          ...(plugin.version ? { version: plugin.version } : {}),
          ...(plugin.author ? { author: plugin.author } : {}),
        });
      }
    } catch (err) {
      console.warn('[MarketplaceBridge] The Gateway plugin list failed:', err);
    }

    try {
      const catalogue = await gatewayStreamBridge.request<GatewayPluginsCatalogResult>(
        'plugins.catalog.browse',
        { pageSize: 100 },
        10_000,
      );
      for (const entry of catalogue.items ?? []) {
        const id = readEntryId(entry);
        if (!id || items.has(id)) {
          continue;
        }
        items.set(id, {
          id,
          name: entry.name ?? id,
          category: 'plugins',
          section: 'integrations',
          brandIcon: entry.name ?? id,
          description: entry.description ?? '',
          installed: false,
          ...(entry.version ? { version: entry.version } : {}),
          ...(entry.author ? { author: entry.author } : {}),
        });
      }
    } catch (err) {
      console.warn('[MarketplaceBridge] The Gateway plugin catalogue failed:', err);
    }

    return Array.from(items.values());
  }

  /** Enables or disables a plugin in the Gateway. */
  public async togglePlugin(payload: MarketplaceTogglePayload): Promise<MarketplaceOperationResult> {
    if (!gatewayStreamBridge.getStatus().connected) {
      return { success: false, error: 'The Gateway is offline; the plugin was not changed.' };
    }
    try {
      await gatewayStreamBridge.request(
        'plugins.setEnabled',
        { pluginId: payload.id, enabled: payload.enable },
        10_000,
      );
      return { success: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { success: false, error: message };
    }
  }

  /** Lists the skills the Gateway library holds. */
  public async listSkills(): Promise<readonly MarketplaceItemPayload[]> {
    if (!gatewayStreamBridge.getStatus().connected) {
      return [];
    }
    const items = new Map<string, MarketplaceItemPayload>();
    try {
      const library = await gatewayStreamBridge.request<GatewaySkillsLibraryResult>(
        'skills.library.list',
        {},
        10_000,
      );
      for (const skill of library.skills ?? library.items ?? []) {
        const id = readEntryId(skill);
        if (!id) {
          continue;
        }
        if (typeof skill.revision === 'string' && skill.revision) {
          this.skillRevisions.set(id, skill.revision);
        }
        items.set(id, {
          id,
          name: skill.name ?? skill.slug ?? id,
          category: 'skills',
          section: 'installed',
          brandIcon: 'skill-cube',
          description: skill.description ?? '',
          installed: true,
          ...(skill.version ? { version: skill.version } : {}),
          ...(skill.author ? { author: skill.author } : {}),
        });
      }
    } catch (err) {
      console.warn('[MarketplaceBridge] The Gateway skill library failed:', err);
    }
    return Array.from(items.values());
  }

  /** Enables or disables a skill of the Gateway library. */
  public async toggleSkill(payload: MarketplaceTogglePayload): Promise<MarketplaceOperationResult> {
    if (!gatewayStreamBridge.getStatus().connected) {
      return { success: false, error: 'The Gateway is offline; the skill was not changed.' };
    }
    const revision = this.skillRevisions.get(payload.id);
    if (!revision) {
      return {
        success: false,
        error: `The Gateway did not publish a revision for '${payload.id}'.`,
      };
    }
    try {
      await gatewayStreamBridge.request(
        'skills.library.mutate',
        {
          skillId: payload.id,
          expectedRevision: revision,
          action: payload.enable ? 'enable' : 'disable',
        },
        10_000,
      );
      return { success: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { success: false, error: message };
    }
  }

  /**
   * Adds a custom plugin, skill or MCP server.
   *
   * The gateway owns every catalogue: a plugin is installed through the
   * gateway's own install method, a skill through the skill library. The
   * desktop keeps no list of its own.
   */
  public async addCustomExtension(
    payload: MarketplaceAddCustomPayload
  ): Promise<MarketplaceOperationResult> {
    const { type, name, description } = payload;
    if (!name || !description) {
      return { success: false, error: 'Name and description are required.' };
    }
    if (!gatewayStreamBridge.getStatus().connected) {
      return { success: false, error: 'The Gateway is offline; nothing was added.' };
    }

    try {
      if (type === 'plugin') {
        await gatewayStreamBridge.request('plugins.install', {
          source: 'npm',
          spec: name,
        });
        return { success: true };
      }
      if (type === 'skill') {
        await gatewayStreamBridge.request('skills.library.save', {
          slug: name,
          content: description,
          expectedRevision: null,
        });
        return { success: true };
      }
      return {
        success: false,
        error:
          'The Gateway does not register MCP servers over the wire, and the configuration it publishes is redacted. Add the server to the Gateway configuration.',
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { success: false, error: message };
    }
  }
}

export function registerMarketplaceBridge(mainWindow?: BrowserWindow | null): () => void {
  const bridge = new MarketplaceBridge();

  const handleListPlugins = async (): Promise<readonly MarketplaceItemPayload[]> => {
    return bridge.listPlugins();
  };

  const handleTogglePlugin = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: MarketplaceTogglePayload
  ): Promise<MarketplaceOperationResult> => {
    return bridge.togglePlugin(payload);
  };

  const handleListSkills = async (): Promise<readonly MarketplaceItemPayload[]> => {
    return bridge.listSkills();
  };

  const handleToggleSkill = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: MarketplaceTogglePayload
  ): Promise<MarketplaceOperationResult> => {
    return bridge.toggleSkill(payload);
  };

  const handleAddCustom = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: MarketplaceAddCustomPayload
  ): Promise<MarketplaceOperationResult> => {
    return bridge.addCustomExtension(payload);
  };

  ipcMain.handle(IPC_CHANNELS.MARKETPLACE_LIST_PLUGINS, handleListPlugins);
  ipcMain.handle(IPC_CHANNELS.MARKETPLACE_TOGGLE_PLUGIN, handleTogglePlugin);
  ipcMain.handle(IPC_CHANNELS.MARKETPLACE_LIST_SKILLS, handleListSkills);
  ipcMain.handle(IPC_CHANNELS.MARKETPLACE_TOGGLE_SKILL, handleToggleSkill);
  ipcMain.handle(IPC_CHANNELS.MARKETPLACE_ADD_CUSTOM, handleAddCustom);

  return () => {
    ipcMain.removeHandler(IPC_CHANNELS.MARKETPLACE_LIST_PLUGINS);
    ipcMain.removeHandler(IPC_CHANNELS.MARKETPLACE_TOGGLE_PLUGIN);
    ipcMain.removeHandler(IPC_CHANNELS.MARKETPLACE_LIST_SKILLS);
    ipcMain.removeHandler(IPC_CHANNELS.MARKETPLACE_TOGGLE_SKILL);
    ipcMain.removeHandler(IPC_CHANNELS.MARKETPLACE_ADD_CUSTOM);
  };
}
