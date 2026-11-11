import { atom } from 'nanostores';
import type {
  MarketplaceItem,
  MarketplaceOperations,
  CustomItemPayload,
} from '@zavorth/ui';
import { desktopBridge } from '@/core/bridge/DesktopBridge';

export type DesktopSurface = 'workspace' | 'marketplace' | 'bots';

export const activeSurfaceStore = atom<DesktopSurface>('workspace');

export function openMarketplace(): void {
  activeSurfaceStore.set('marketplace');
}

export function closeMarketplace(): void {
  activeSurfaceStore.set('workspace');
}

export function openBotsStudio(): void {
  activeSurfaceStore.set('bots');
}

export function closeBotsStudio(): void {
  activeSurfaceStore.set('workspace');
}

export function toggleActiveSurface(): void {
  const current = activeSurfaceStore.get();
  activeSurfaceStore.set(current === 'marketplace' ? 'workspace' : 'marketplace');
}

export const desktopMarketplaceOperations: MarketplaceOperations = {
  listPlugins: async (): Promise<readonly MarketplaceItem[]> => {
    try {
      const items = await desktopBridge.marketplaceListPlugins();
      return items as readonly MarketplaceItem[];
    } catch (err) {
      console.error('[MarketplaceBus] Error listing plugins:', err);
      return [];
    }
  },

  listSkills: async (): Promise<readonly MarketplaceItem[]> => {
    try {
      const items = await desktopBridge.marketplaceListSkills();
      return items as readonly MarketplaceItem[];
    } catch (err) {
      console.error('[MarketplaceBus] Error listing skills:', err);
      return [];
    }
  },

  togglePluginInstall: async (item: MarketplaceItem, nextState: boolean): Promise<boolean> => {
    try {
      const result = await desktopBridge.marketplaceTogglePlugin({
        id: item.id,
        name: item.name,
        enable: nextState,
        category: 'plugins',
      });
      return result.success;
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
};
