export type MarketplaceTab = 'skills' | 'connectors' | 'plugins' | 'agents' | 'providers';

export type MarketplaceViewMode = 'discover' | 'yours';

export type ToolPermissionState = 'allow' | 'approval' | 'deny';

export interface ConnectorTool {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly permission: ToolPermissionState;
}

export type SkillFilterGroup = 'all' | 'personal' | 'system';

export type PluginSection = 'channels' | 'integrations' | 'infrastructure' | 'search' | 'core';

export interface MarketplaceItem {
  readonly id: string;
  readonly name: string;
  readonly category: 'plugins' | 'skills' | 'connectors' | 'providers';
  readonly section: PluginSection | 'installed';
  readonly brandIcon: string;
  readonly description: string;
  readonly installed: boolean;
  readonly version?: string;
  readonly author?: string;
  readonly filterGroup?: 'personal' | 'system';
  readonly capabilities?: readonly string[];
  readonly status?: 'active' | 'inactive' | 'error' | 'installing';
  readonly endpointUrl?: string;
  readonly command?: string;
  readonly instructions?: string;
  readonly typeLabel?: 'Desktop' | 'Web' | 'Custom' | 'Cloud';
  readonly tools?: readonly ConnectorTool[];
}

export interface CustomItemPayload {
  readonly type: 'mcp' | 'plugin' | 'skill';
  readonly name: string;
  readonly description: string;
  readonly command?: string;
  readonly transport?: 'stdio' | 'streamable-http' | 'sse';
  readonly url?: string;
  readonly args?: readonly string[];
  readonly env?: Readonly<Record<string, string>>;
  readonly confirmRisk?: boolean;
}

export interface MarketplaceOperations {
  readonly listPlugins: () => Promise<readonly MarketplaceItem[]>;
  readonly listSkills: () => Promise<readonly MarketplaceItem[]>;
  readonly togglePluginInstall: (item: MarketplaceItem, nextState: boolean) => Promise<boolean>;
  readonly toggleSkillInstall: (item: MarketplaceItem, nextState: boolean) => Promise<boolean>;
  readonly addCustomItem?: (payload: CustomItemPayload) => Promise<boolean>;
  readonly listToolPermissions?: () => Promise<Readonly<Record<string, Readonly<Record<string, ToolPermissionState>>>>>;
  readonly updateToolPermission?: (itemId: string, toolId: string, permission: ToolPermissionState) => Promise<boolean>;
  readonly getConnectorConfig?: (item: MarketplaceItem) => Promise<Readonly<Record<string, string>>>;
  readonly saveConnectorConfig?: (item: MarketplaceItem, config: Readonly<Record<string, string>>) => Promise<boolean>;
  readonly testSkill?: (skill: MarketplaceItem) => Promise<{ ok: boolean; message?: string }>;
  readonly listSkillLocks?: () => Promise<Readonly<Record<string, boolean>>>;
  readonly toggleSkillLock?: (skillId: string, locked: boolean) => Promise<boolean>;
  readonly saveSkillContent?: (skillId: string, content: string) => Promise<{ ok: boolean; error?: string }>;
}
