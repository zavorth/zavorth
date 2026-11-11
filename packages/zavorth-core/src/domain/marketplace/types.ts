import type { InstantMs } from '../../contracts';

/** The protocol an agent adapter speaks to reach its runtime. */
export type AgentAdapterKind = 'cli' | 'http' | 'acp' | 'mcp';

/** One agent offered by the marketplace. */
export interface AgentMarketplaceEntry {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly author: string;
  readonly version: string;
  readonly adapter: AgentAdapterKind;
  readonly command: string | null;
  readonly endpoint: string | null;
  readonly category: string;
  readonly tags: readonly string[];
  readonly downloads: number;
  readonly rating: number;
  readonly ratingCount: number;
  readonly verified: boolean;
  readonly createdAt: InstantMs;
  readonly updatedAt: InstantMs;
  readonly config: Readonly<Record<string, unknown>>;
}

/** How much the marketplace trusts a skill. */
export type SkillTrustLevel = 'unknown' | 'community' | 'verified' | 'official';

/** How dangerous a skill is considered to be. */
export type SkillRiskLevel = 'low' | 'medium' | 'high' | 'blocked';

/** One skill offered by the marketplace. */
export interface SkillMarketplaceEntry {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly author: string;
  readonly version: string;
  readonly category: string;
  readonly tags: readonly string[];
  readonly trustLevel: SkillTrustLevel;
  readonly riskLevel: SkillRiskLevel;
  readonly downloads: number;
  readonly updatedAt: InstantMs;
  readonly dependencies: readonly string[];
}

/** The policy that governs what the marketplace may offer. */
export interface MarketplaceConfig {
  readonly maxAgents: number;
  readonly requireVerification: boolean;
  readonly allowedCategories: readonly string[];
}

/** The categories the marketplace accepts when no policy says otherwise. */
export const DEFAULT_MARKETPLACE_CATEGORIES: readonly string[] = [
  'coding',
  'analysis',
  'review',
  'testing',
  'devops',
  'research',
  'creative',
  'automation',
];

/** The policy applied when the host does not configure one. */
export const DEFAULT_MARKETPLACE_CONFIG: MarketplaceConfig = {
  maxAgents: 500,
  requireVerification: false,
  allowedCategories: DEFAULT_MARKETPLACE_CATEGORIES,
};
