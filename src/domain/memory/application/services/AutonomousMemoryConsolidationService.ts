import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  ProjectEvolutionMemoryService,
  type MemoryRule,
} from '../../../../shared/infrastructure/storage/ProjectEvolutionMemoryService.js';
import { SessionPersistenceService } from '../../../../shared/infrastructure/storage/SessionPersistenceService.js';
import { KnowledgeGraphStore } from '../../infrastructure/graph/KnowledgeGraphStore.js';

/** Stable graph node id prefix for nodes materialized from project memory rules. */
const RULE_NODE_ID_PREFIX = 'memory:rule:';

export interface ConsolidatedFact {
  readonly id: string;
  readonly category: MemoryRule['category'];
  readonly rule: string;
  readonly confidence: number;
  readonly occurrenceCount: number;
  readonly sources: readonly string[];
}

export interface ConsolidationReport {
  readonly timestamp: number;
  readonly sessionsScanned: number;
  readonly totalMessagesAnalyzed: number;
  readonly factsExtracted: readonly ConsolidatedFact[];
  readonly newRulesPersisted: number;
  readonly factsSuperseded: number;
  readonly memoryFilePath: string;
}

export interface ConsolidationOptions {
  readonly minOccurrences?: number;
  readonly minConfidence?: number;
  readonly maxSessionsToScan?: number;
  readonly projectRoot?: string;
}

export interface AutonomousMemoryConsolidationServiceOptions {
  readonly projectRoot?: string;
  /**
   * Optional knowledge graph store. When present, every contradiction archived
   * during consolidation is also recorded in the graph: the corresponding rule
   * nodes are materialized (stable ids prefixed with `memory:rule:`) and linked
   * through a `supersedes` edge via `supersedeNode`.
   */
  readonly graphStore?: KnowledgeGraphStore;
}

export class AutonomousMemoryConsolidationService {
  private readonly projectRoot: string;
  private readonly graphStore: KnowledgeGraphStore | null;

  constructor(options: AutonomousMemoryConsolidationServiceOptions = {}) {
    this.projectRoot = options.projectRoot || process.cwd();
    this.graphStore = options.graphStore ?? null;
  }

  public consolidate(options: ConsolidationOptions = {}): ConsolidationReport {
    const minOccurrences = options.minOccurrences || 2;
    const minConfidence = options.minConfidence || 0.7;
    const maxSessions = options.maxSessionsToScan || 50;

    const sessions = SessionPersistenceService.listSessions(maxSessions);
    let totalMessagesAnalyzed = 0;

    const candidateFacts = new Map<string, { category: MemoryRule['category']; count: number; sources: Set<string> }>();

    for (const session of sessions) {
      const messages = session.messages || [];
      totalMessagesAnalyzed += messages.length;

      for (const msg of messages) {
        const text = typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content);
        this.extractEngineeringFactsFromText(text, session.id, candidateFacts);
      }
    }

    const consolidatedFacts: ConsolidatedFact[] = [];
    let newRulesPersisted = 0;
    let factsSuperseded = 0;

    for (const [ruleText, meta] of candidateFacts.entries()) {
      const confidence = Math.min(1.0, 0.5 + meta.count * 0.15);
      if (meta.count >= minOccurrences && confidence >= minConfidence) {
        const factId = `fact_${Date.now()}_${consolidatedFacts.length + 1}`;
        const fact: ConsolidatedFact = {
          id: factId,
          category: meta.category,
          rule: ruleText,
          confidence,
          occurrenceCount: meta.count,
          sources: Array.from(meta.sources),
        };

        consolidatedFacts.push(fact);

        // Check if rule already exists before persisting
        const existingRules = ProjectEvolutionMemoryService.listRules();
        const alreadyExists = existingRules.some((r) => r.rule.toLowerCase() === ruleText.toLowerCase());

        if (!alreadyExists) {
          // Persist the successor rule first so archival can reference a concrete successor id.
          const successorRule = ProjectEvolutionMemoryService.addRule(meta.category, ruleText);
          newRulesPersisted++;

          // Truth maintenance: archive contradictory older rules instead of
          // physically deleting them (superseded rules stay on disk).
          for (const existing of existingRules) {
            if (existing.category !== meta.category || !this.detectContradiction(existing.rule, ruleText)) {
              continue;
            }

            const archived = ProjectEvolutionMemoryService.supersedeRule(
              existing.id,
              successorRule.id,
              `Superseded by consolidated fact: ${ruleText}`,
            );
            if (archived) {
              factsSuperseded++;
              this.recordSupersessionInGraph(existing, successorRule, ruleText);
            }
          }
        }
      }
    }

    const memoryFilePath = this.syncToMemoryMarkdown(consolidatedFacts);

    return {
      timestamp: Date.now(),
      sessionsScanned: sessions.length,
      totalMessagesAnalyzed,
      factsExtracted: consolidatedFacts,
      newRulesPersisted,
      factsSuperseded,
      memoryFilePath,
    };
  }

  /**
   * Records a contradiction archival in the knowledge graph when a graph store
   * is injected: materializes both rule nodes (idempotent upserts with stable
   * `memory:rule:` ids) and archives the old node through `supersedeNode`,
   * creating the canonical `supersedes` edge. Without a graph store this is a
   * no-op — the rule archival on disk already happened.
   */
  private recordSupersessionInGraph(
    supersededRule: MemoryRule,
    successorRule: MemoryRule,
    reason: string,
  ): void {
    const graphStore = this.graphStore;
    if (!graphStore) {
      return;
    }

    const supersededNodeId = this.ensureRuleNodeInGraph(graphStore, supersededRule);
    const successorNodeId = this.ensureRuleNodeInGraph(graphStore, successorRule);
    graphStore.supersedeNode(supersededNodeId, successorNodeId, `Contradicted by consolidated fact: ${reason}`);
  }

  private ensureRuleNodeInGraph(graphStore: KnowledgeGraphStore, rule: MemoryRule): string {
    const nodeId = `${RULE_NODE_ID_PREFIX}${rule.id}`;
    graphStore.upsertNode(nodeId, rule.rule, 'rule', {
      category: rule.category,
      source: rule.source,
    });
    return nodeId;
  }

  private detectContradiction(existingRuleText: string, newFactText: string): boolean {
    const existing = existingRuleText.toLowerCase();
    const candidate = newFactText.toLowerCase();

    // 1. Direct polarity flip on shared topic tokens
    const negationKeywords = ['do not', 'never', 'avoid', 'prohibit', 'forbidden'];
    const existingIsNegative = negationKeywords.some((w) => existing.includes(w));
    const candidateIsNegative = negationKeywords.some((w) => candidate.includes(w));

    const stopWords = new Set([
      'always', 'never', 'avoid', 'prohibit', 'forbidden', 'enforce', 'require',
      'strictly', 'use', 'using', 'project', 'with', 'from', 'this', 'that', 'should', 'must'
    ]);
    const existingTokens = existing.split(/\W+/).filter((t) => t.length > 3 && !stopWords.has(t));
    const candidateTokens = candidate.split(/\W+/).filter((t) => t.length > 3 && !stopWords.has(t));
    const commonTokens = existingTokens.filter((t) => candidateTokens.includes(t));

    if (commonTokens.length >= 2 && existingIsNegative !== candidateIsNegative) {
      return true;
    }

    // 2. Mutually exclusive technological / architectural paradigms
    const mutuallyExclusivePairs: Array<[string, string]> = [
      ['jest', 'vitest'],
      ['npm', 'pnpm'],
      ['yarn', 'pnpm'],
      ['sqlite', 'postgres'],
      ['redux', 'zustand'],
      ['javascript', 'typescript'],
    ];

    for (const [a, b] of mutuallyExclusivePairs) {
      if ((existing.includes(a) && candidate.includes(b)) || (existing.includes(b) && candidate.includes(a))) {
        return true;
      }
    }

    return false;
  }

  private extractEngineeringFactsFromText(
    text: string,
    sessionId: string,
    collector: Map<string, { category: MemoryRule['category']; count: number; sources: Set<string> }>
  ): void {
    const lower = text.toLowerCase();

    // Pattern 1: Architecture conventions
    if (lower.includes('domain-driven design') || lower.includes('ddd boundary') || lower.includes('clean architecture')) {
      this.recordCandidate(
        'Project strictly enforces Domain-Driven Design (DDD) boundaries and modular architecture.',
        'architecture',
        sessionId,
        collector
      );
    }
    if (lower.includes('strict typescript') || lower.includes('zero any') || lower.includes('strict typing')) {
      this.recordCandidate(
        'Enforce strict TypeScript typing across all modules with zero untyped dynamic casting.',
        'code_style',
        sessionId,
        collector
      );
    }
    if (lower.includes('english-first') || lower.includes('100% in english') || lower.includes('en-first')) {
      this.recordCandidate(
        'Codebase is strictly English-first for all symbols, types, tests, and documentation.',
        'code_style',
        sessionId,
        collector
      );
    }
    if (lower.includes('vitest') && lower.includes('desktop')) {
      this.recordCandidate(
        'Use Vitest for testing desktop frontend components and Jest for backend services.',
        'testing',
        sessionId,
        collector
      );
    }
  }

  private recordCandidate(
    rule: string,
    category: MemoryRule['category'],
    source: string,
    collector: Map<string, { category: MemoryRule['category']; count: number; sources: Set<string> }>
  ): void {
    const existing = collector.get(rule);
    if (existing) {
      existing.count++;
      existing.sources.add(source);
    } else {
      collector.set(rule, {
        category,
        count: 1,
        sources: new Set([source]),
      });
    }
  }

  private syncToMemoryMarkdown(facts: readonly ConsolidatedFact[]): string {
    const zavorthDir = path.join(this.projectRoot, '.zavorth');
    if (!fs.existsSync(zavorthDir)) {
      fs.mkdirSync(zavorthDir, { recursive: true });
    }

    const memoryMdPath = path.join(zavorthDir, 'MEMORY.md');
    const lines: string[] = [
      '# Project Consolidated Long-Term Memory',
      '',
      `_Last distilled: ${new Date().toISOString()}_`,
      '',
      '## Architectural & Engineering Invariants',
      '',
    ];

    const allRules = ProjectEvolutionMemoryService.listRules();
    for (const rule of allRules) {
      lines.push(`- **[${rule.category.toUpperCase()}]** ${rule.rule} _(source: ${rule.source})_`);
    }

    if (facts.length > 0) {
      lines.push('');
      lines.push('## Recently Distilled Session Facts');
      lines.push('');
      for (const fact of facts) {
        lines.push(`- **[${fact.category.toUpperCase()}]** ${fact.rule} _(confidence: ${Math.round(fact.confidence * 100)}%, observed: ${fact.occurrenceCount}x)_`);
      }
    }

    lines.push('');
    fs.writeFileSync(memoryMdPath, lines.join('\n'), 'utf8');
    return memoryMdPath;
  }
}
