import { describe, expect, it } from 'vitest';

import {
  DEFAULT_MARKETPLACE_CATEGORIES,
  DEFAULT_MARKETPLACE_CONFIG,
  filterAgentCatalogueByConfig,
  rankAgentCatalogue,
  rankSkillCatalogue,
  searchAgentCatalogue,
  searchSkillCatalogue,
  type AgentMarketplaceEntry,
  type SkillMarketplaceEntry,
} from '../../../src/domain/marketplace';

interface AgentOverrides {
  readonly id: string;
  readonly name?: string;
  readonly author?: string;
  readonly category?: string;
  readonly tags?: readonly string[];
  readonly downloads?: number;
  readonly rating?: number;
  readonly verified?: boolean;
}

function makeAgent(overrides: AgentOverrides): AgentMarketplaceEntry {
  const name = overrides.name ?? overrides.id;

  return {
    id: overrides.id,
    name,
    description: `The ${name} agent for daily work.`,
    author: overrides.author ?? 'zavorth',
    version: '1.0.0',
    adapter: 'cli',
    command: 'zavorth-agent',
    endpoint: null,
    category: overrides.category ?? 'coding',
    tags: overrides.tags ?? [],
    downloads: overrides.downloads ?? 0,
    rating: overrides.rating ?? 0,
    ratingCount: 12,
    verified: overrides.verified ?? false,
    createdAt: 1_000,
    updatedAt: 2_000,
    config: {},
  };
}

function makeSkill(overrides: {
  readonly id: string;
  readonly name?: string;
  readonly category?: string;
  readonly tags?: readonly string[];
  readonly trustLevel?: SkillMarketplaceEntry['trustLevel'];
  readonly downloads?: number;
}): SkillMarketplaceEntry {
  const name = overrides.name ?? overrides.id;

  return {
    id: overrides.id,
    name,
    description: `The ${name} skill.`,
    author: 'zavorth',
    version: '1.0.0',
    category: overrides.category ?? 'coding',
    tags: overrides.tags ?? [],
    trustLevel: overrides.trustLevel ?? 'unknown',
    riskLevel: 'low',
    downloads: overrides.downloads ?? 0,
    updatedAt: 2_000,
    dependencies: [],
  };
}

describe('marketplace search', () => {
  const catalogue: readonly AgentMarketplaceEntry[] = [
    makeAgent({ id: 'agent-a', name: 'Reviewer', tags: ['code', 'quality'] }),
    makeAgent({ id: 'agent-b', name: 'Auditor', category: 'review', tags: ['quality'] }),
    makeAgent({ id: 'agent-c', name: 'Planner', author: 'ada', category: 'analysis' }),
  ];

  it('searches the name, the description and the author', () => {
    expect(searchAgentCatalogue(catalogue, { search: 'reviewer' }).map((entry) => entry.id)).toEqual([
      'agent-a',
    ]);
    expect(searchAgentCatalogue(catalogue, { search: 'ada' }).map((entry) => entry.id)).toEqual([
      'agent-c',
    ]);
  });

  it('filters by category', () => {
    expect(searchAgentCatalogue(catalogue, { category: 'review' }).map((entry) => entry.id)).toEqual([
      'agent-b',
    ]);
  });

  it('filters by tag', () => {
    expect(searchAgentCatalogue(catalogue, { tag: 'quality' }).map((entry) => entry.id)).toEqual([
      'agent-a',
      'agent-b',
    ]);
  });

  it('combines the filters', () => {
    expect(
      searchAgentCatalogue(catalogue, { search: 'agent', category: 'analysis', tag: 'quality' }),
    ).toEqual([]);
  });

  it('returns everything for an empty query', () => {
    expect(searchAgentCatalogue(catalogue, {})).toHaveLength(3);
  });

  it('searches the skill catalogue the same way', () => {
    const skills: readonly SkillMarketplaceEntry[] = [
      makeSkill({ id: 'skill-a', name: 'Formatter', tags: ['code'] }),
      makeSkill({ id: 'skill-b', name: 'Profiler', category: 'review', tags: ['speed'] }),
    ];

    expect(searchSkillCatalogue(skills, { search: 'formatter' }).map((entry) => entry.id)).toEqual([
      'skill-a',
    ]);
    expect(searchSkillCatalogue(skills, { category: 'review' }).map((entry) => entry.id)).toEqual([
      'skill-b',
    ]);
    expect(searchSkillCatalogue(skills, { tag: 'speed' }).map((entry) => entry.id)).toEqual([
      'skill-b',
    ]);
  });
});

describe('marketplace ranking', () => {
  it('ranks verification, then rating, then downloads', () => {
    const ranked = rankAgentCatalogue([
      makeAgent({ id: 'agent-plain', rating: 5, downloads: 900 }),
      makeAgent({ id: 'agent-verified', verified: true, rating: 1, downloads: 1 }),
      makeAgent({ id: 'agent-rated', rating: 4, downloads: 10 }),
      makeAgent({ id: 'agent-downloaded', rating: 4, downloads: 500 }),
    ]);

    expect(ranked.map((entry) => entry.id)).toEqual([
      'agent-verified',
      'agent-plain',
      'agent-downloaded',
      'agent-rated',
    ]);
  });

  it('breaks a tie on the identifier', () => {
    const ranked = rankAgentCatalogue([
      makeAgent({ id: 'agent-z', verified: true, rating: 4.5, downloads: 100 }),
      makeAgent({ id: 'agent-a', verified: true, rating: 4.5, downloads: 100 }),
    ]);

    expect(ranked.map((entry) => entry.id)).toEqual(['agent-a', 'agent-z']);
  });

  it('does not change the catalogue it was given', () => {
    const catalogue: readonly AgentMarketplaceEntry[] = [
      makeAgent({ id: 'agent-b', verified: true }),
      makeAgent({ id: 'agent-a' }),
    ];

    rankAgentCatalogue(catalogue);

    expect(catalogue.map((entry) => entry.id)).toEqual(['agent-b', 'agent-a']);
  });

  it('ranks the skills by trust and then by downloads', () => {
    const ranked = rankSkillCatalogue([
      makeSkill({ id: 'skill-a', trustLevel: 'community', downloads: 500 }),
      makeSkill({ id: 'skill-b', trustLevel: 'official', downloads: 1 }),
      makeSkill({ id: 'skill-c', trustLevel: 'verified', downloads: 900 }),
    ]);

    expect(ranked.map((entry) => entry.id)).toEqual(['skill-b', 'skill-c', 'skill-a']);
  });
});

describe('marketplace configuration', () => {
  it('carries the documented defaults', () => {
    expect(DEFAULT_MARKETPLACE_CONFIG.maxAgents).toBe(500);
    expect(DEFAULT_MARKETPLACE_CONFIG.requireVerification).toBe(false);
    expect(DEFAULT_MARKETPLACE_CONFIG.allowedCategories).toEqual([
      'coding',
      'analysis',
      'review',
      'testing',
      'devops',
      'research',
      'creative',
      'automation',
    ]);
    expect(DEFAULT_MARKETPLACE_CATEGORIES).toEqual(DEFAULT_MARKETPLACE_CONFIG.allowedCategories);
  });

  it('keeps only the entries the policy admits', () => {
    const catalogue: readonly AgentMarketplaceEntry[] = [
      makeAgent({ id: 'agent-a', category: 'coding', verified: true }),
      makeAgent({ id: 'agent-b', category: 'coding', verified: false }),
      makeAgent({ id: 'agent-c', category: 'gaming' }),
    ];

    expect(
      filterAgentCatalogueByConfig(catalogue, {
        maxAgents: 500,
        requireVerification: true,
        allowedCategories: ['coding'],
      }).map((entry) => entry.id),
    ).toEqual(['agent-a']);

    expect(
      filterAgentCatalogueByConfig(catalogue, DEFAULT_MARKETPLACE_CONFIG).map((entry) => entry.id),
    ).toEqual(['agent-a', 'agent-b']);
  });

  it('never offers more agents than the ceiling allows', () => {
    const catalogue: readonly AgentMarketplaceEntry[] = [
      makeAgent({ id: 'agent-a' }),
      makeAgent({ id: 'agent-b' }),
      makeAgent({ id: 'agent-c' }),
    ];

    expect(
      filterAgentCatalogueByConfig(catalogue, {
        maxAgents: 2,
        requireVerification: false,
        allowedCategories: ['coding'],
      }),
    ).toHaveLength(2);
  });
});
