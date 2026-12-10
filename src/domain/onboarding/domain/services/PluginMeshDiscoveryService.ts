import path from 'node:path';
import { PluginDiscoveryService } from '../../../ecosystem/application/PluginDiscoveryService.js';
import type { ZavorthDiscoveredPlugin } from '../../../../contracts/core/PluginRuntimeContract.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';
import { logger } from '../../../../logger.js';

export type DiscoveredPluginDescriptor = {
  id: string;
  name: string;
  description: string;
  category: 'system' | 'web' | 'coding' | 'productivity' | 'channel' | 'custom';
  installed: boolean;
  enabled: boolean;
  source: 'bundled' | 'workspace' | 'user';
  capabilities: string[];
};

export type PluginMeshDiscoveryOptions = {
  projectRoot?: string;
  pluginDiscoveryService?: PluginDiscoveryService;
};

export class PluginMeshDiscoveryService {
  private readonly projectRoot: string;
  private readonly discovery: PluginDiscoveryService;

  constructor(options: PluginMeshDiscoveryOptions = {}) {
    this.projectRoot = path.resolve(options.projectRoot || process.cwd());
    this.discovery =
      options.pluginDiscoveryService ||
      new PluginDiscoveryService({
        projectRoot: this.projectRoot,
        workspaceRoot: this.projectRoot,
      });
  }

  public async discover(): Promise<DiscoveredPluginDescriptor[]> {
    try {
      const snapshot = this.discovery.discover({ projectRoot: this.projectRoot });
      return snapshot.plugins.map((plugin: ZavorthDiscoveredPlugin) => {
        const manifest = plugin.manifest;
        const category = this.inferCategory(plugin.pluginId, manifest?.description || '');
        const capabilities: string[] = [];

        if (manifest?.capabilities && typeof manifest.capabilities === 'object') {
          for (const key of Object.keys(manifest.capabilities)) {
            capabilities.push(key);
          }
        }

        return {
          id: plugin.pluginId,
          name: manifest?.label || plugin.pluginId,
          description: manifest?.description || 'Zavorth extension plugin',
          category,
          installed: plugin.state.installed,
              enabled: plugin.state.enabled,
          source: plugin.sourceKind === 'bundled' ? 'bundled' : plugin.sourceKind === 'workspace' ? 'workspace' : 'user',
          capabilities,
        };
      });
    } catch {
      // Graceful fallback: return empty list on filesystem or registry error
      return [];
    }
  }

  private inferCategory(id: string, description: string): DiscoveredPluginDescriptor['category'] {
    const text = `${id} ${description}`.toLowerCase();
    if (text.includes(CHANNEL_IDS.telegram) || text.includes(CHANNEL_IDS.discord) || text.includes('slack') || text.includes('channel')) {
      return 'channel';
    }
    if (text.includes('code') || text.includes('git') || text.includes('lsp') || text.includes('developer')) {
      return 'coding';
    }
    if (text.includes('web') || text.includes('browser') || text.includes('search') || text.includes('scrape')) {
      return 'web';
    }
    if (text.includes('pdf') || text.includes('document') || text.includes('notes') || text.includes('task')) {
      return 'productivity';
    }
    return 'system';
  }
}
