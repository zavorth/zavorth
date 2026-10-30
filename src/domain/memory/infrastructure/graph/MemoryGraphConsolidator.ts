/**
 * Memory Graph Consolidator.
 * Synthesizes facts, rules, user preferences, and project decisions into the knowledge graph store.
 * Strictly typed (Zero any) and EN-First.
 */

import { KnowledgeGraphStore } from './KnowledgeGraphStore.js';
import type { ExtractedFact, ConsolidationResult } from './types.js';
export type { ExtractedFact, ConsolidationResult };
import { z } from 'zod';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import type {
  SemanticFact,
  SemanticFactExtractorPort,
  SemanticRelationRule as DomainSemanticRelationRule,
} from '../../domain/SemanticFactPorts.js';
import { ConsolidateFactsUseCase } from '../../application/ConsolidateFactsUseCase.js';
import {
  matchSemanticFactLine,
  SemanticRuleRegistryAdapter,
} from '../../../../shared/infrastructure/memory/SemanticRuleRegistryAdapter.js';
import { KnowledgeGraphFactStoreAdapter } from '../../../../shared/infrastructure/memory/KnowledgeGraphFactStoreAdapter.js';
import { toSafeNodeId } from '../../../../shared/infrastructure/memory/graphNodeId.js';
import type { DecisionCausalityService } from '../../application/DecisionCausalityService.js';

export type SemanticRelationRule = DomainSemanticRelationRule;

export const CANONICAL_SEMANTIC_RELATION_RULES: readonly SemanticRelationRule[] = [
  {
    relation: 'invalidates',
    triggers: ['deprecated by', 'supersedes', 'replaces', 'invalidates'],
    subjectCategory: 'decision',
    objectCategory: 'decision',
  },
  {
    relation: 'precedes',
    triggers: ['prerequisite for', 'precedes', 'before'],
    subjectCategory: 'decision',
    objectCategory: 'architecture',
  },
  {
    relation: 'derived_from',
    triggers: ['derived from', 'forked from', 'based on'],
    subjectCategory: 'architecture',
    objectCategory: 'architecture',
  },
  {
    relation: 'prefers',
    triggers: ['always use', 'prefers', 'preferred'],
    subjectCategory: 'preference',
    objectCategory: 'rule',
    defaultSubject: 'User',
  },
  {
    relation: 'uses',
    triggers: ['depends on', 'built with', 'using', 'uses'],
    subjectCategory: 'technology',
    objectCategory: 'technology',
  },
];

export class SemanticRelationRuleRegistry extends SemanticRuleRegistryAdapter {
  constructor(initialRules: readonly SemanticRelationRule[] = CANONICAL_SEMANTIC_RELATION_RULES) {
    super(initialRules);
  }
}

export const defaultSemanticRelationRegistry = new SemanticRelationRuleRegistry();

export interface ISemanticFactExtractor {
  extractFacts(text: string): Promise<readonly ExtractedFact[]> | readonly ExtractedFact[];
}

export class RuleBasedSemanticFactExtractor implements ISemanticFactExtractor {
  private readonly registry: SemanticRelationRuleRegistry;

  constructor(registry: SemanticRelationRuleRegistry = defaultSemanticRelationRegistry) {
    this.registry = registry;
  }

  public extractFacts(text: string): readonly ExtractedFact[] {
    const lines = text.split('\n');
    const results: ExtractedFact[] = [];
    const rules = this.registry.getRules();
    for (const line of lines) {
      const fact = parseSemanticFactFromLine(line, rules);
      if (fact) {
        results.push(fact);
      }
    }
    return results;
  }
}

export interface LlmFactExtractorEngine {
  completePrompt(prompt: string): Promise<string>;
}

/** Schema contract for LLM-emitted facts; anything else is dropped, never ingested raw. */
const LLM_EXTRACTED_FACT_ITEM_SCHEMA = z.object({
  subject: z.string().min(1),
  subjectCategory: z
    .enum(['decision', 'architecture', 'preference', 'technology', 'rule'])
    .default('decision'),
  relation: z.enum(['invalidates', 'precedes', 'derived_from', 'prefers', 'uses']),
  object: z.string().min(1),
  objectCategory: z
    .enum(['decision', 'architecture', 'preference', 'technology', 'rule'])
    .default('decision'),
  description: z.string().optional(),
  weight: z.number().optional(),
});

function stripJsonFence(raw: string): string {
  let text = String(raw ?? '').trim();
  if (text.startsWith('```')) {
    text = text.slice(3);
    if (text.toLowerCase().startsWith('json')) {
      text = text.slice(4);
    }
    text = text.trimStart();
  }
  if (text.endsWith('```')) {
    text = text.slice(0, -3).trimEnd();
  }
  return text;
}

export class LlmSemanticFactExtractor implements ISemanticFactExtractor {
  private readonly engine: LlmFactExtractorEngine;
  private readonly fallbackExtractor: ISemanticFactExtractor;

  constructor(
    engine: LlmFactExtractorEngine,
    fallbackExtractor: ISemanticFactExtractor = new RuleBasedSemanticFactExtractor(),
  ) {
    this.engine = engine;
    this.fallbackExtractor = fallbackExtractor;
  }

  public async extractFacts(text: string): Promise<readonly ExtractedFact[]> {
    const trimmed = text.trim();
    if (!trimmed) return [];
    try {
      const prompt = `You are a universal knowledge graph fact extraction engine.
Extract semantic relations between entities, concepts, or decisions from the following text (which may be in any natural language) into a JSON array.

Each item must have:
- subject: string (the entity or concept)
- subjectCategory: 'decision' | 'architecture' | 'preference' | 'technology' | 'rule'
- relation: 'invalidates' | 'precedes' | 'derived_from' | 'prefers' | 'uses'
- object: string (the related target)
- objectCategory: 'decision' | 'architecture' | 'preference' | 'technology' | 'rule'

Input text:
"""
${trimmed}
"""

Respond strictly with a valid JSON array and nothing else.`;

      const raw = await this.engine.completePrompt(prompt);
      const cleaned = stripJsonFence(raw).trim();
      const parsed: unknown = JSON.parse(cleaned);
      if (Array.isArray(parsed)) {
        const validFacts: ExtractedFact[] = [];
        for (const item of parsed) {
          const result = LLM_EXTRACTED_FACT_ITEM_SCHEMA.safeParse(item);
          if (result.success) {
            validFacts.push(result.data);
          } else {
            logger.warn('[LlmSemanticFactExtractor] Dropped fact outside the schema contract', {
              issues: result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '),
            });
          }
        }
        if (validFacts.length > 0) {
          return validFacts;
        }
      }
    } catch (err: unknown) {
      logger.warn('[LlmSemanticFactExtractor] Semantic fact extraction fallback engaged', {
        error: asErrorLike(err).message,
      });
    }
    return this.fallbackExtractor.extractFacts(text);
  }
}

export { toSafeNodeId };

const DOMAIN_SEMANTIC_RELATIONS: readonly string[] = ['invalidates', 'precedes', 'derived_from', 'prefers', 'uses'];
const DOMAIN_SEMANTIC_CATEGORIES: readonly string[] = ['decision', 'architecture', 'preference', 'technology', 'rule'];

function toDomainSemanticFact(fact: ExtractedFact): SemanticFact | null {
  if (!DOMAIN_SEMANTIC_RELATIONS.includes(fact.relation)) return null;
  if (!DOMAIN_SEMANTIC_CATEGORIES.includes(fact.subjectCategory)) return null;
  if (!DOMAIN_SEMANTIC_CATEGORIES.includes(fact.objectCategory)) return null;
  return {
    subject: fact.subject,
    subjectCategory: fact.subjectCategory as SemanticFact['subjectCategory'],
    relation: fact.relation as SemanticFact['relation'],
    object: fact.object,
    objectCategory: fact.objectCategory as SemanticFact['objectCategory'],
    description: fact.description,
    weight: fact.weight,
  };
}

export function parseSemanticFactFromLine(
  line: string,
  rules: readonly SemanticRelationRule[] = defaultSemanticRelationRegistry.getRules(),
): ExtractedFact | null {
  return matchSemanticFactLine(line, rules);
}

export interface MemoryGraphConsolidatorOptions {
  readonly extractor?: ISemanticFactExtractor;
  readonly ruleRegistry?: SemanticRelationRuleRegistry;
  readonly llmEngine?: LlmFactExtractorEngine;
  readonly causalCascade?: Pick<DecisionCausalityService, 'onPremiseInvalidated'> | null;
}

export class MemoryGraphConsolidator {
  private readonly store: KnowledgeGraphStore;
  private readonly extractor: ISemanticFactExtractor;
  private readonly causalCascade: Pick<DecisionCausalityService, 'onPremiseInvalidated'> | null;

  constructor(store: KnowledgeGraphStore, options: MemoryGraphConsolidatorOptions = {}) {
    this.store = store;
    this.causalCascade = options.causalCascade ?? null;
    const ruleFallback = new RuleBasedSemanticFactExtractor(
      options.ruleRegistry || defaultSemanticRelationRegistry,
    );
    if (options.extractor) {
      this.extractor = options.extractor;
    } else if (options.llmEngine) {
      this.extractor = new LlmSemanticFactExtractor(options.llmEngine, ruleFallback);
    } else {
      this.extractor = ruleFallback;
    }
  }

  /**
   * A premise just stopped holding: ask the causality service which recorded
   * decisions depended on it. Only fires when the service is wired and
   * notifications are enabled.
   */
  private notifyCausalInvalidation(fact: ExtractedFact): void {
    if (!this.causalCascade) return;
    try {
      this.causalCascade.onPremiseInvalidated({
        premiseLabel: fact.object,
        invalidatedBy: fact.subject,
        reason: fact.description,
      });
    } catch (err: unknown) {
      logger.debug(`[GraphConsolidator] Causal cascade skipped: ${asErrorLike(err).message}`);
    }
  }

  /**
   * Ingests a structured fact directly into the graph.
   */
  public ingestFact(fact: ExtractedFact): { nodeAId: string; nodeBId: string; edgeId: string } {
    const safeSubjId = toSafeNodeId(fact.subject);
    const safeObjId = toSafeNodeId(fact.object);

    const nodeA = this.store.upsertNode(
      safeSubjId,
      fact.subject,
      fact.subjectCategory,
      {},
      fact.description,
      fact.weight || 1,
    );

    const nodeB = this.store.upsertNode(
      safeObjId,
      fact.object,
      fact.objectCategory,
      {},
      undefined,
      fact.weight || 1,
    );

    const edge = this.store.upsertEdge(
      safeSubjId,
      safeObjId,
      fact.relation,
      undefined,
      fact.weight || 1,
    );

    logger.debug(`[GraphConsolidator] Consolidated fact: (${fact.subject}) -[${fact.relation}]-> (${fact.object})`);

    return {
      nodeAId: nodeA.node.id,
      nodeBId: nodeB.node.id,
      edgeId: edge.edge.id,
    };
  }

  /**
   * Consolidates a batch of facts and returns statistics.
   */
  public consolidateBatch(facts: ExtractedFact[]): ConsolidationResult {
    let nodesAdded = 0;
    let nodesUpdated = 0;
    let edgesAdded = 0;
    let edgesUpdated = 0;

    for (const fact of facts) {
      const safeSubjId = toSafeNodeId(fact.subject);
      const safeObjId = toSafeNodeId(fact.object);

      const resA = this.store.upsertNode(safeSubjId, fact.subject, fact.subjectCategory, {}, fact.description, fact.weight || 1);
      if (resA.isNew) nodesAdded++; else nodesUpdated++;

      const resB = this.store.upsertNode(safeObjId, fact.object, fact.objectCategory, {}, undefined, fact.weight || 1);
      if (resB.isNew) nodesAdded++; else nodesUpdated++;

      const resEdge = this.store.upsertEdge(safeSubjId, safeObjId, fact.relation, undefined, fact.weight || 1);
      if (resEdge.isNew) edgesAdded++; else edgesUpdated++;

      if (fact.relation === 'invalidates') {
        this.notifyCausalInvalidation(fact);
      }
    }

    return {
      nodesAdded,
      nodesUpdated,
      edgesAdded,
      edgesUpdated,
      factsProcessed: facts.length,
    };
  }

  /**
   * Synthesizes a causal relationship (invalidates, precedes, derived_from) between two knowledge nodes.
   */
  public synthesizeCausalEdge(input: {
    sourceId: string;
    targetId: string;
    relation: 'invalidates' | 'precedes' | 'derived_from';
    sourceLabel?: string;
    targetLabel?: string;
    sourceCategory?: ExtractedFact['subjectCategory'];
    targetCategory?: ExtractedFact['objectCategory'];
    reason?: string;
    weight?: number;
  }): { nodeAId: string; nodeBId: string; edgeId: string } {
    const safeSubjId = toSafeNodeId(input.sourceId);
    const safeObjId = toSafeNodeId(input.targetId);

    const nodeA = this.store.upsertNode(
      safeSubjId,
      input.sourceLabel || input.sourceId,
      input.sourceCategory || 'decision',
      {},
      input.reason,
      input.weight || 1,
    );

    const nodeB = this.store.upsertNode(
      safeObjId,
      input.targetLabel || input.targetId,
      input.targetCategory || 'decision',
      {},
      undefined,
      input.weight || 1,
    );

    const edge = this.store.upsertEdge(
      safeSubjId,
      safeObjId,
      input.relation,
      input.reason ? { reason: input.reason } : undefined,
      input.weight || 1,
    );

    logger.debug(`[GraphConsolidator] Synthesized causal edge: (${input.sourceId}) -[${input.relation}]-> (${input.targetId})`);

    return {
      nodeAId: nodeA.node.id,
      nodeBId: nodeB.node.id,
      edgeId: edge.edge.id,
    };
  }

  /**
   * Consolidates facts extracted from session text through the
   * ConsolidateFactsUseCase pipeline (extract → persist → stats).
   */
  public async extractAndConsolidateSemantic(
    text: string,
    options?: { extractor?: ISemanticFactExtractor },
  ): Promise<ConsolidationResult> {
    const activeExtractor = options?.extractor || this.extractor;
    const extractorPort: SemanticFactExtractorPort = {
      extractFacts: async (input) => {
        const facts: SemanticFact[] = [];
        for (const fact of await activeExtractor.extractFacts(input)) {
          const domainFact = toDomainSemanticFact(fact);
          if (domainFact) {
            facts.push(domainFact);
          } else {
            logger.warn(`[GraphConsolidator] Skipped fact outside the semantic contract: (${fact.subject}) -[${fact.relation}]-> (${fact.object})`);
          }
        }
        return facts;
      },
    };
    const storeAdapter = new KnowledgeGraphFactStoreAdapter(this.store);
    const useCase = new ConsolidateFactsUseCase({ extractor: extractorPort, store: storeAdapter });
    const result = await useCase.consolidate(text);
    return storeAdapter.buildResult(result.facts.length);
  }
}

