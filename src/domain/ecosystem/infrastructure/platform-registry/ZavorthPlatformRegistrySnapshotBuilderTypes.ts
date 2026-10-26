import type { CanonicalSkillLoader } from '../../skills/CanonicalSkillLoader.js';
import type { McpManifestLoader } from '../../../../domain/ecosystem/mcp/McpManifest.js';
import type {
  ZavorthPlatformCatalogCollection,
  ZavorthPlatformCatalogEntry,
  ZavorthPlatformCatalogRecipe,
  ZavorthPlatformCatalogSourceService,
} from '../../application/ZavorthPlatformCatalogSourceService.js';
import type { ZavorthPlatformCatalogSyncStatus } from '../../application/ZavorthPlatformCatalogSyncService.js';
import type { ZavorthLearningPlaneService } from '../../../../application/services/ZavorthLearningPlaneService.js';
import type { ZavorthPluginRegistryService } from '../../application/ZavorthPluginRegistryService.js';
import type { PluginStateService } from '../../application/PluginStateService.js';
import type { SkillSourceRegistryService } from '../skills/SkillSourceRegistryService.js';
import type {
  ZavorthPlatformRegistryCollection,
  ZavorthPlatformRegistryEntry,
  ZavorthPlatformRegistryRecipe,
} from '../../../platform-ecosystem/application/ZavorthPlatformRegistryService.js';

export type ZavorthPlatformRegistrySnapshotBuilderRuntime = {
  now?: () => Date;
  pluginRegistryService?: Pick<ZavorthPluginRegistryService, 'buildSnapshot' | 'buildStatusSummary'>;
  catalogSourceService?: Pick<
    ZavorthPlatformCatalogSourceService,
    'listEntries' | 'listCollections' | 'listRecipes' | 'readSyncStatus'
  >;
  skillLoader?: Pick<CanonicalSkillLoader, 'loadAll'>;
  skillSourceRegistryService?: Pick<SkillSourceRegistryService, 'listSearchSources'>;
  mcpManifestLoader?: Pick<McpManifestLoader, 'load'>;
  pluginStateService?: Pick<PluginStateService, 'getState' | 'resolveState'>;
  learningPlaneService?: Pick<ZavorthLearningPlaneService, 'buildSnapshot'>;
};

export type PlatformRegistryCatalogState = {
  entries: ZavorthPlatformCatalogEntry[];
  collections: ZavorthPlatformCatalogCollection[];
  recipes: ZavorthPlatformCatalogRecipe[];
  sync: ZavorthPlatformCatalogSyncStatus;
  byId: Map<string, ZavorthPlatformCatalogEntry>;
};

export type PlatformRegistryResolvedGraph = {
  catalogSync: ZavorthPlatformCatalogSyncStatus;
  allEntries: ZavorthPlatformRegistryEntry[];
  entries: ZavorthPlatformRegistryEntry[];
  collections: ZavorthPlatformRegistryCollection[];
  recipes: ZavorthPlatformRegistryRecipe[];
};
