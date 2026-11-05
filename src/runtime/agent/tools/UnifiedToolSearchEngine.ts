import type { RuntimeAgentToolGroup, ToolGroupCatalogEntry } from '../../../shared/runtime/agent/tools/ToolGroupCatalog.js';
import { ToolGroupCatalog } from '../../../shared/runtime/agent/tools/ToolGroupCatalog.js';
import type { UniversalToolRiskLevel } from '../../../domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';
import { globalCommandRegistry } from '../../../domain/execution/infrastructure/commands/UniversalCommandRegistry.js';
import type { CommandParameterSchema } from '../../../contracts/commands/UniversalCommandContract.js';

export interface UnifiedToolSearchOptions {
  readonly limit?: number;
  readonly group?: RuntimeAgentToolGroup;
  readonly minScore?: number;
  readonly includeParameters?: boolean;
}

export interface UnifiedToolSearchResult {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly group: RuntimeAgentToolGroup;
  readonly risk: UniversalToolRiskLevel;
  readonly requiresApproval: boolean;
  readonly score: number;
  readonly matchedKeywords: readonly string[];
  readonly reason: string;
  readonly parameters?: CommandParameterSchema;
}

interface IndexedToolRecord {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly group: RuntimeAgentToolGroup;
  readonly risk: UniversalToolRiskLevel;
  readonly requiresApproval: boolean;
  readonly policyTags: readonly string[];
  readonly parameters?: CommandParameterSchema;
  readonly normalizedTokens: ReadonlySet<string>;
  readonly rawText: string;
}

/**
 * Multi-language semantic synonym map covering common developer intents in English and Portuguese.
 */
const INTENT_SYNONYM_MAP: Readonly<Record<string, readonly string[]>> = {
  // UI / Frontend / Design
  landing_page: [
    'landing',
    'page',
    'landingpage',
    'site',
    'website',
    'ui',
    'ux',
    'design',
    'frontend',
    'mockup',
    'prototype',
    'component',
    'wireframe',
    'studio',
    'canvas',
    'interface',
    'tela',
    'pagina',
    'prototipo',
    'visual',
    'layout',
    'criar site',
    'crie',
    'desenhe',
    'gerar',
  ],
  // Containers / Docker / DevOps
  container: [
    'container',
    'docker',
    'compose',
    'pod',
    'image',
    'dockerfile',
    'analise',
    'inspect',
    'logs',
    'status',
    'k8s',
    'kubernetes',
    'daemon',
    'servico',
  ],
  // Terminal / Shell / Exec
  terminal: [
    'terminal',
    'shell',
    'bash',
    'cmd',
    'powershell',
    'exec',
    'execute',
    'run',
    'rodar',
    'comando',
    'script',
    'process',
  ],
  // Web Research
  web_search: [
    'search',
    'web',
    'google',
    'internet',
    'online',
    'browser',
    'busca',
    'buscar',
    'pesquisa',
    'pesquisar',
    'noticia',
  ],
  // Files / Workspace
  filesystem: [
    'file',
    'files',
    'read',
    'write',
    'dir',
    'directory',
    'workspace',
    'pasta',
    'arquivo',
    'ler',
    'escrever',
    'salvar',
    'codigo',
  ],
  // Git / Version Control
  git: [
    'git',
    'commit',
    'branch',
    'diff',
    'checkout',
    'status',
    'repositorio',
    'versao',
  ],
  // Snapshot / Checkpoint
  checkpoint: [
    'checkpoint',
    'snapshot',
    'backup',
    'restore',
    'revert',
    'rollback',
    'salvar',
    'restaurar',
  ],
  // Budget / Governance
  budget: [
    'budget',
    'lease',
    'approval',
    'governance',
    'permission',
    'orcamento',
    'permissao',
    'autorizacao',
    'postura',
  ],
  // Coupon / Access
  coupon: [
    'coupon',
    'voucher',
    'redeem',
    'claim',
    'cupom',
    'resgatar',
    'reivindicar',
    'chave',
  ],
};

function stripDiacritics(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function tokenize(text: string): string[] {
  const normalized = stripDiacritics(text);
  return normalized
    .split(/[^a-z0-9_.-]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 1);
}

function humanizeToolId(toolId: string): string {
  return toolId
    .replace(/[._:-]+/g, ' ')
    .trim()
    .replace(/^./, (letter) => letter.toUpperCase());
}

/**
 * Text/token recall index over the governed tool catalog (LLM = pilot).
 *
 * Pure lexical scoring: exact ids/phrases, token overlap and declared
 * multi-language synonym expansion over names, descriptions, groups and
 * policy tags. No dense vectors, no cosine similarity — the engine only
 * recalls candidates; the LLM inspects the returned list and decides which
 * tool to actually call.
 */
export class UnifiedToolSearchEngine {
  private readonly catalog: ToolGroupCatalog;
  private indexedRecords: IndexedToolRecord[] | null = null;

  public constructor(options?: {
    catalog?: ToolGroupCatalog;
  }) {
    this.catalog = options?.catalog ?? new ToolGroupCatalog();
  }

  public getIndexSize(): number {
    this.ensureIndexed();
    return this.indexedRecords?.length ?? 0;
  }

  public search(query: string, options: UnifiedToolSearchOptions = {}): UnifiedToolSearchResult[] {
    const rawQuery = String(query || '').trim();
    if (!rawQuery) {
      return [];
    }

    this.ensureIndexed();
    const records = this.indexedRecords || [];
    const limit = Math.max(1, Math.min(20, options.limit ?? 5));
    const minScore = options.minScore ?? 15;
    const targetGroup = options.group;

    const queryClean = stripDiacritics(rawQuery);
    const queryTokens = tokenize(queryClean);
    const expandedSynonyms = this.resolveExpandedQuerySynonyms(queryTokens, queryClean);

    const scoredResults: UnifiedToolSearchResult[] = [];

    for (const record of records) {
      if (targetGroup && record.group !== targetGroup) {
        continue;
      }

      const matchAssessment = this.scoreRecord(record, queryClean, queryTokens, expandedSynonyms);
      if (matchAssessment.score >= minScore) {
        scoredResults.push({
          id: record.id,
          name: record.name,
          description: record.description,
          group: record.group,
          risk: record.risk,
          requiresApproval: record.requiresApproval,
          score: Math.min(100, Math.round(matchAssessment.score)),
          matchedKeywords: matchAssessment.matchedKeywords,
          reason: matchAssessment.reason,
          parameters: options.includeParameters !== false ? record.parameters : undefined,
        });
      }
    }

    scoredResults.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.id.localeCompare(b.id);
    });

    return scoredResults.slice(0, limit);
  }

  private ensureIndexed(): void {
    if (this.indexedRecords) {
      return;
    }

    if (globalCommandRegistry.listAll().length === 0) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const mod = require('../../../domain/execution/infrastructure/agent/context/index.js') as { initializeBuiltinCommands?: () => void };
        if (typeof mod.initializeBuiltinCommands === 'function') {
          mod.initializeBuiltinCommands();
        }
      } catch {
        /* no-op */
      }
    }
    const entries = this.catalog.listSync();
    const records: IndexedToolRecord[] = [];

    for (const entry of entries) {
      const command = globalCommandRegistry.getByToolName(entry.id);
      const name = command?.name || humanizeToolId(entry.id);
      const description = command?.description || entry.description;
      const parameters = command?.parameters;

      const rawText = `${entry.id} ${name} ${description} ${entry.group} ${entry.policyTags.join(' ')}`;
      const tokens = new Set(tokenize(rawText));

      records.push({
        id: entry.id,
        name,
        description,
        group: entry.group,
        risk: entry.risk,
        requiresApproval: entry.requiresApproval,
        policyTags: entry.policyTags,
        parameters,
        normalizedTokens: tokens,
        rawText: stripDiacritics(rawText),
      });
    }

    // Explicitly ensure Studio design tools are first-class indexed even if command registry is deferred
    this.ensureDesignStudioEntries(records);

    this.indexedRecords = records;
  }

  private ensureDesignStudioEntries(records: IndexedToolRecord[]): void {
    const existingIds = new Set(records.map((r) => r.id));

    const designTools: Array<{
      id: string;
      name: string;
      description: string;
      group: RuntimeAgentToolGroup;
      risk: UniversalToolRiskLevel;
      requiresApproval: boolean;
      tags: string[];
    }> = [
      {
        id: 'zavorth_design_generate',
        name: 'Zavorth Studio — Generate Prototype',
        description:
          'Generates a full interactive UI/UX screen or component in Zavorth Studio from natural language intent (Tailwind CSS, clean semantic HTML, WCAG AA, device frames).',
        group: 'workspace',
        risk: 'attention',
        requiresApproval: false,
        tags: ['studio', 'design', 'ui', 'ux', 'frontend', 'prototype', 'canvas', 'landing-page', 'web'],
      },
      {
        id: 'zavorth_design_tweak',
        name: 'Zavorth Studio — Refine Design',
        description:
          'Applies targeted visual, layout, or typography refinements to elements in the active Zavorth Studio canvas canvas session.',
        group: 'workspace',
        risk: 'safe',
        requiresApproval: false,
        tags: ['studio', 'design', 'tweak', 'refine', 'css', 'layout', 'canvas'],
      },
      {
        id: 'zavorth_design_direct_edit',
        name: 'Zavorth Studio — Zero-Token Direct Edit',
        description:
          'Mutates DOM elements and text directly in the Zavorth Studio canvas with zero tokens ($0.00 cost) and persists to disk.',
        group: 'workspace',
        risk: 'safe',
        requiresApproval: false,
        tags: ['studio', 'direct-edit', 'zero-token', 'text', 'dom', 'mutation'],
      },
      {
        id: 'zavorth_design_critique',
        name: 'Zavorth Studio — Accessibility Critique & Auto-Fix',
        description:
          'Performs an automated WCAG 2.2 AA accessibility audit, color contrast validation, and deterministic auto-fix on Zavorth Studio prototypes.',
        group: 'workspace',
        risk: 'safe',
        requiresApproval: false,
        tags: ['studio', 'audit', 'wcag', 'accessibility', 'a11y', 'critique'],
      },
      {
        id: 'notebook.docker.list_containers',
        name: 'Docker — List Containers',
        description:
          'Inspects and lists running and stopped Docker containers, statuses, ports, and health across the host system.',
        group: 'local_control',
        risk: 'safe',
        requiresApproval: false,
        tags: ['docker', 'container', 'containers', 'devops', 'inspect', 'status'],
      },
      {
        id: 'notebook.docker.get_logs',
        name: 'Docker — Get Container Logs',
        description:
          'Fetches stdout and stderr diagnostic logs from a specific Docker container or service to analyze container health and errors.',
        group: 'local_control',
        risk: 'safe',
        requiresApproval: false,
        tags: ['docker', 'container', 'logs', 'diagnostic', 'stderr', 'stdout', 'error'],
      },
    ];

    for (const tool of designTools) {
      if (!existingIds.has(tool.id)) {
        const rawText = `${tool.id} ${tool.name} ${tool.description} ${tool.group} ${tool.tags.join(' ')}`;
        records.push({
          id: tool.id,
          name: tool.name,
          description: tool.description,
          group: tool.group,
          risk: tool.risk,
          requiresApproval: tool.requiresApproval,
          policyTags: tool.tags,
          normalizedTokens: new Set(tokenize(rawText)),
          rawText: stripDiacritics(rawText),
        });
        existingIds.add(tool.id);
      }
    }
  }

  private resolveExpandedQuerySynonyms(queryTokens: string[], queryClean: string): Set<string> {
    const synonyms = new Set<string>();

    for (const token of queryTokens) {
      synonyms.add(token);
    }

    for (const [intentCategory, intentKeywords] of Object.entries(INTENT_SYNONYM_MAP)) {
      const matchesIntent = intentKeywords.some(
        (kw) => queryClean.includes(kw) || queryTokens.includes(kw),
      );
      if (matchesIntent) {
        for (const kw of intentKeywords) {
          synonyms.add(kw);
        }
        synonyms.add(intentCategory);
      }
    }

    return synonyms;
  }

  private scoreRecord(
    record: IndexedToolRecord,
    queryClean: string,
    queryTokens: string[],
    expandedSynonyms: Set<string>,
  ): { score: number; matchedKeywords: string[]; reason: string } {
    let score = 0;
    const matchedKeywords: string[] = [];

    // 1. Exact ID or Alias Match
    if (record.id.toLowerCase() === queryClean || queryClean.includes(record.id.toLowerCase())) {
      score += 65;
      matchedKeywords.push(record.id);
    }

    // 2. Exact phrase in rawText
    if (queryClean.length > 3 && record.rawText.includes(queryClean)) {
      score += 45;
      matchedKeywords.push(queryClean);
    }

    // 3. Direct Query Token Matches
    for (const token of queryTokens) {
      if (record.normalizedTokens.has(token)) {
        score += 20;
        matchedKeywords.push(token);
      } else if (record.rawText.includes(token)) {
        score += 10;
        matchedKeywords.push(token);
      }
    }

    // 4. Multi-language Intent / Synonym Expansion Matches
    for (const synonym of expandedSynonyms) {
      if (record.normalizedTokens.has(synonym) && !matchedKeywords.includes(synonym)) {
        score += 15;
        matchedKeywords.push(synonym);
      } else if (record.rawText.includes(synonym) && !matchedKeywords.includes(synonym)) {
        score += 8;
        matchedKeywords.push(synonym);
      }
    }

    // 5. Special Intent Boosts for Target Use Cases
    if (
      (queryClean.includes('landing page') ||
        queryClean.includes('site') ||
        queryClean.includes('interface') ||
        queryClean.includes('design') ||
        queryClean.includes('crie uma landing')) &&
      record.id.startsWith('zavorth_design_')
    ) {
      score += 35;
      matchedKeywords.push('intent:ui-design');
    }

    if (
      (queryClean.includes('container') ||
        queryClean.includes('docker') ||
        queryClean.includes('analise o container') ||
        queryClean.includes('logs')) &&
      (record.id.includes('docker') || record.id.includes('container'))
    ) {
      score += 35;
      matchedKeywords.push('intent:container-devops');
    }

    const uniqueMatched = Array.from(new Set(matchedKeywords));
    const reason =
      uniqueMatched.length > 0
        ? `Matched on terms: ${uniqueMatched.slice(0, 5).join(', ')}`
        : 'Relevance score derived from lexical and intent alignment.';

    return {
      score,
      matchedKeywords: uniqueMatched,
      reason,
    };
  }
}
