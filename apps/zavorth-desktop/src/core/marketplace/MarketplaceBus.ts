import type {
  MarketplaceItem,
  MarketplaceOperations,
  CustomItemPayload,
  ToolPermissionState,
} from '@zavorth/ui';
import { desktopBridge } from '../bridge/DesktopBridge';
import {
  getChannelPlugins,
  toggleChannelInstall,
} from '../channels/ChannelsBus';

export const desktopMarketplaceOperations: MarketplaceOperations = {
  listPlugins: async (): Promise<readonly MarketplaceItem[]> => {
    try {
      // 1. Fetch channel plugins dynamically from canonical channels catalog
      const channelPlugins = getChannelPlugins();
      const channelIdsSet = new Set(channelPlugins.map((c) => c.id));

      // 2. Fetch external / host IPC plugins
      let hostPlugins: readonly MarketplaceItem[] = [];
      try {
        const items = await desktopBridge.marketplaceListPlugins();
        if (Array.isArray(items)) {
          hostPlugins = items as readonly MarketplaceItem[];
        }
      } catch (ipcErr) {
        // Desktop bridge may not be connected in web preview or isolated test mode
      }

      // 3. Deduplicate and merge: channel plugins take precedence for channels section
      const nonDuplicateHostPlugins = hostPlugins.filter((p) => !channelIdsSet.has(p.id));

      return [...channelPlugins, ...nonDuplicateHostPlugins];
    } catch (err) {
      console.error('[MarketplaceBus] Error listing plugins:', err);
      return getChannelPlugins();
    }
  },

  listSkills: async (): Promise<readonly MarketplaceItem[]> => {
    try {
      const items = await desktopBridge.marketplaceListSkills();
      return (items as readonly MarketplaceItem[]) || [];
    } catch (err) {
      console.error('[MarketplaceBus] Error listing skills:', err);
      return [];
    }
  },

  togglePluginInstall: async (item: MarketplaceItem, nextState: boolean): Promise<boolean> => {
    try {
      // If it is a channel plugin, route to canonical ChannelsBus
      if (item.section === 'channels' || item.id.startsWith('channel-')) {
        await toggleChannelInstall(item.id, nextState);
      }

      // Also notify host bridge if active
      try {
        await desktopBridge.marketplaceTogglePlugin({
          id: item.id,
          name: item.name,
          enable: nextState,
          category: 'plugins',
        });
      } catch {
        // Bridge may be passive or in standalone mode
      }

      return true;
    } catch (err) {
      console.error(`[MarketplaceBus] Error toggling plugin ${item.id}:`, err);
      return false;
    }
  },

  toggleSkillInstall: async (item: MarketplaceItem, nextState: boolean): Promise<boolean> => {
    try {
      const result = await desktopBridge.marketplaceToggleSkill({
        id: item.id,
        name: item.name,
        enable: nextState,
        category: 'skills',
      });
      return result.success;
    } catch (err) {
      console.error(`[MarketplaceBus] Error toggling skill ${item.id}:`, err);
      return false;
    }
  },

  addCustomItem: async (payload: CustomItemPayload): Promise<boolean> => {
    try {
      const result = await desktopBridge.marketplaceAddCustom({
        type: payload.type,
        name: payload.name,
        description: payload.description,
        command: payload.command,
      });
      return result.success;
    } catch (err) {
      console.error('[MarketplaceBus] Error adding custom item:', err);
      return false;
    }
  },

  listToolPermissions: async () => {
    try {
      return await desktopBridge.marketplaceListToolPermissions();
    } catch {
      return {};
    }
  },

  updateToolPermission: async (
    itemId: string,
    toolId: string,
    permission: ToolPermissionState,
  ): Promise<boolean> => {
    try {
      const result = await desktopBridge.marketplaceSetToolPermission({
        itemId,
        toolId,
        state: permission,
      });
      return result.success;
    } catch (err) {
      console.error(`[MarketplaceBus] Error updating tool permission ${itemId}:${toolId}:`, err);
      return false;
    }
  },
};
