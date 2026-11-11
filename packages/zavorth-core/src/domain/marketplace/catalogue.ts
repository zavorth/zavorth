import type {
  AgentMarketplaceEntry,
  MarketplaceConfig,
  SkillMarketplaceEntry,
  SkillTrustLevel,
} from './types';

/** The filters a marketplace lookup understands. */
export interface CatalogueQuery {
  /** A free-text search over the name, the description and the author. */
  readonly search?: string | undefined;
  /** The category the entry must belong to. */
  readonly category?: string | undefined;
  /** The tag the entry must carry. */
  readonly tag?: string | undefined;
}

/**
 * Compares two identifiers without depending on a locale.
 *
 * @param left - The first identifier.
 * @param right - The second identifier.
 * @returns A negative number, zero or a positive number.
 */
function compareIds(left: string, right: string): number {
  if (left < right) {
    return -1;
  }
  if (left > right) {
    return 1;
  }
  return 0;
}

/**
 * Tells whether a catalogue entry matches a free-text search.
 *
 * @param entry - The entry being tested.
 * @param search - The raw search term.
 * @returns `true` when the entry mentions the term.
 */
function matchesSearch(
  entry: { readonly name: string; readonly description: string; readonly author: string },
  search: string,
): boolean {
  const needle = search.trim().toLowerCase();
  if (needle === '') {
    return true;
  }
  return (
    entry.name.toLowerCase().includes(needle) ||
    entry.description.toLowerCase().includes(needle) ||
    entry.author.toLowerCase().includes(needle)
  );
}

/**
 * Tells whether an entry carries a tag.
 *
 * @param tags - The tags of the entry.
 * @param tag - The tag being looked for.
 * @returns `true` when the entry carries the tag.
 */
function hasTag(tags: readonly string[], tag: string): boolean {
  const needle = tag.trim().toLowerCase();
  return tags.some((candidate) => candidate.toLowerCase() === needle);
}

/**
 * Searches the agent catalogue.
 *
 * @param entries - The catalogue to search.
 * @param query - The filters to apply.
 * @returns The matching entries, in catalogue order.
 */
export function searchAgentCatalogue(
  entries: readonly AgentMarketplaceEntry[],
  query: CatalogueQuery,
): readonly AgentMarketplaceEntry[] {
  return entries.filter((entry) => {
    if (!matchesSearch(entry, query.search ?? '')) {
      return false;
    }
    if (query.category !== undefined && entry.category !== query.category) {
      return false;
    }
    if (query.tag !== undefined && !hasTag(entry.tags, query.tag)) {
      return false;
    }
    return true;
  });
}

/**
 * Searches the skill catalogue.
 *
 * @param entries - The catalogue to search.
 * @param query - The filters to apply.
 * @returns The matching entries, in catalogue order.
 */
export function searchSkillCatalogue(
  entries: readonly SkillMarketplaceEntry[],
  query: CatalogueQuery,
): readonly SkillMarketplaceEntry[] {
  return entries.filter((entry) => {
    if (!matchesSearch(entry, query.search ?? '')) {
      return false;
    }
    if (query.category !== undefined && entry.category !== query.category) {
      return false;
    }
    if (query.tag !== undefined && !hasTag(entry.tags, query.tag)) {
      return false;
    }
    return true;
  });
}

/**
 * Ranks agent entries: verified first, then by rating, then by downloads.
 *
 * Entries that compare equal on all three criteria are ordered by id, so
 * the ranking is stable and reproducible.
 *
 * @param entries - The entries to rank.
 * @returns A new array holding the entries in rank order.
 */
export function rankAgentCatalogue(
  entries: readonly AgentMarketplaceEntry[],
): readonly AgentMarketplaceEntry[] {
  return [...entries].sort((left, right) => {
    if (left.verified !== right.verified) {
      return left.verified ? -1 : 1;
    }
    if (left.rating !== right.rating) {
      return right.rating - left.rating;
    }
    if (left.downloads !== right.downloads) {
      return right.downloads - left.downloads;
    }
    return compareIds(left.id, right.id);
  });
}

/** The rank of each trust level, from the least to the most trusted. */
const TRUST_LEVEL_RANK: Readonly<Record<SkillTrustLevel, number>> = {
  unknown: 0,
  community: 1,
  verified: 2,
  official: 3,
};

/**
 * Ranks skill entries: the most trusted first, then by downloads.
 *
 * Entries that compare equal are ordered by id, so the ranking is stable
 * and reproducible.
 *
 * @param entries - The entries to rank.
 * @returns A new array holding the entries in rank order.
 */
export function rankSkillCatalogue(
  entries: readonly SkillMarketplaceEntry[],
): readonly SkillMarketplaceEntry[] {
  return [...entries].sort((left, right) => {
    const trust = TRUST_LEVEL_RANK[right.trustLevel] - TRUST_LEVEL_RANK[left.trustLevel];
    if (trust !== 0) {
      return trust;
    }
    if (left.downloads !== right.downloads) {
      return right.downloads - left.downloads;
    }
    return compareIds(left.id, right.id);
  });
}

/**
 * Applies the marketplace policy to the agent catalogue.
 *
 * The category list is a whitelist: an entry whose category is not listed
 * is dropped, which means an empty list admits nothing. The verification
 * requirement drops unverified entries, and the agent ceiling truncates the
 * remainder.
 *
 * @param entries - The catalogue to filter.
 * @param config - The marketplace policy.
 * @returns The entries the policy admits, in catalogue order.
 */
export function filterAgentCatalogueByConfig(
  entries: readonly AgentMarketplaceEntry[],
  config: MarketplaceConfig,
): readonly AgentMarketplaceEntry[] {
  const admitted = entries.filter((entry) => {
    if (!config.allowedCategories.includes(entry.category)) {
      return false;
    }
    if (config.requireVerification && !entry.verified) {
      return false;
    }
    return true;
  });

  return admitted.slice(0, Math.max(0, config.maxAgents));
}
