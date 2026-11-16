export type MarketplaceTab = 'providers' | 'plugins' | 'skills';

export type SkillFilterGroup = 'all' | 'personal' | 'system';

export type PluginSection = 'channels' | 'integrations' | 'infrastructure' | 'search' | 'core';

export interface MarketplaceItem {
  readonly id: string;
  readonly name: string;
  readonly category: 'plugins' | 'skills';
  readonly section: PluginSection | 'installed';
  readonly brandIcon: string;
  readonly description: string;
  readonly installed: boolean;
  readonly version?: string;
  readonly author?: string;
  readonly filterGroup?: 'personal' | 'system';
  readonly capabilities?: readonly string[];
  readonly status?: 'active' | 'inactive' | 'error' | 'installing';
}

export interface CustomItemPayload {
  readonly type: 'mcp' | 'plugin' | 'skill';
  readonly name: string;
  readonly description: string;
  readonly command?: string;
}

export interface MarketplaceOperations {
  readonly listPlugins: () => Promise<readonly MarketplaceItem[]>;
  readonly listSkills: () => Promise<readonly MarketplaceItem[]>;
  readonly togglePluginInstall: (item: MarketplaceItem, nextState: boolean) => Promise<boolean>;
  readonly toggleSkillInstall: (item: MarketplaceItem, nextState: boolean) => Promise<boolean>;
  readonly addCustomItem?: (payload: CustomItemPayload) => Promise<boolean>;
}
