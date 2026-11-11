/**
 * The marketplace vocabulary of Zavorth.
 *
 * Two catalogues — agents and skills — share the same lookup, filtering and
 * ranking rules so that a host renders them the same way.
 */

export {
  DEFAULT_MARKETPLACE_CATEGORIES,
  DEFAULT_MARKETPLACE_CONFIG,
} from './types';
export type {
  AgentAdapterKind,
  AgentMarketplaceEntry,
  MarketplaceConfig,
  SkillMarketplaceEntry,
  SkillRiskLevel,
  SkillTrustLevel,
} from './types';

export {
  filterAgentCatalogueByConfig,
  rankAgentCatalogue,
  rankSkillCatalogue,
  searchAgentCatalogue,
  searchSkillCatalogue,
} from './catalogue';
export type { CatalogueQuery } from './catalogue';
