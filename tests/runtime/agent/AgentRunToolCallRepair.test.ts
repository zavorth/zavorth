import { AgentRunToolCallRepair } from '../../../src/runtime/agent/AgentRunToolCallRepair.js';
import type { ToolCatalogState } from '../../../src/runtime/agent/AgentRunToolCallRepair.js';
import type { ToolDefinition } from '../../../src/providers/ILlmProvider.js';
import { isToolExecutionFailure } from '../../../src/domain/ecosystem/tools/ToolExecutionFailure.js';
import type { UniversalAgentRun } from '../../../src/runtime/agent/UniversalAgentRuntimeTypes.js';
import { LocalEmbeddingService } from '../../../src/domain/memory/infrastructure/embeddings/LocalEmbeddingService.js';
import { MockEmbeddingProvider } from '../../support/MockEmbeddingProvider.js';

/**
 * Deterministic offline coverage for the compact tool catalog ranker and the
 * activate_capabilities mid-turn materialization flow. Injected with
 * MockEmbeddingProvider so every ranking below is reproducible without network.
 */
describe('AgentRunToolCallRepair semantic catalog ranking', () => {
  beforeAll(() => {
    LocalEmbeddingService.setDefaultProvider(new MockEmbeddingProvider());
  });

  afterAll(() => {
    LocalEmbeddingService.setDefaultProvider(null);
  });
  it('prefers a semantic intent match over a trivial lexical substring match', () => {
    const repair = new AgentRunToolCallRepair();
    const ranked = repair.rankCatalogTools(
      [lexicalTrapTool(), semanticIntentTool()],
      'generate art seals',
    );

    // Lexically the trap wins ('art' hides inside "smart", 'seals' inside
    // "celebrations"), but the semantic ranker shares the whole token
    // 'generate' with the intent tool and must rank it first.
    expect(ranked[0]!.name).toBe('image_generate');
    expect(ranked[1]!.name).toBe('moderate_separate_smart_checklist');
  });

  it('keeps lexical results in catalog searches driven by whole-token queries', () => {
    const repair = new AgentRunToolCallRepair();
    const ranked = repair.rankCatalogTools(
      [
        tool('catalog_item_3', 'Catalog filler 3'),
        tool('memory.read', 'Read long-term memory.'),
        ...Array.from({ length: 5 }, (_, index) => tool(`catalog_item_${index}`, `Catalog filler ${index}`)),
      ],
      'long-term memory',
    );

    expect(ranked[0]!.name).toBe('memory.read');
  });

  it('falls back to the deterministic lexical ranker when embeddings are disabled', () => {
    const repair = new AgentRunToolCallRepair(undefined, { semanticEmbedder: null });
    const ranked = repair.rankCatalogTools(
      [lexicalTrapTool(), semanticIntentTool()],
      'generate art seals',
    );

    // No embeddings: the lexical substring score decides (trap first),
    // deterministically.
    expect(ranked[0]!.name).toBe('moderate_separate_smart_checklist');
    expect(ranked[1]!.name).toBe('image_generate');
  });

  it('falls back to the lexical ranker when the embedder throws', () => {
    const repair = new AgentRunToolCallRepair(undefined, {
      semanticEmbedder: () => {
        throw new Error('embedding backend unavailable');
      },
    });
    const ranked = repair.rankCatalogTools(
      [lexicalTrapTool(), semanticIntentTool()],
      'generate art seals',
    );

    expect(ranked[0]!.name).toBe('moderate_separate_smart_checklist');
  });

  it('breaks semantic ties with the lexical score and a stable name order', () => {
    const repair = new AgentRunToolCallRepair();
    const ranked = repair.rankCatalogTools(
      [
        tool('zzz_unrelated_beta', 'Totally unrelated beta content'),
        tool('aaa_unrelated_alpha', 'Totally unrelated alpha content'),
      ],
      'long-term memory',
    );

    // Zero cosine for both: lexical tiebreak is also 0, so the stable name
    // order decides deterministically.
    expect(ranked.map((entry) => entry.name)).toEqual([
      'aaa_unrelated_alpha',
      'zzz_unrelated_beta',
    ]);
  });
});

describe('AgentRunToolCallRepair activate_capabilities materialization', () => {
  it('materializes semantically activated catalog tools for the next native round', () => {
    const run = baseRun();
    const catalog = [
      tool('read_file', 'Read local files.'),
      ...Array.from({ length: 14 }, (_, index) => tool(`catalog_item_${index}`, `Catalog filler ${index}`)),
      tool('memory.read', 'Read long-term memory.'),
    ];
    const liveTools = [catalog[0]!];
    const knownToolNames = new Set([catalog[0]!.name]);
    // The resolver seeds the per-run catalog state before the native loop
    // starts (AgentRunToolResolver.resolveNativeTools): allTools carries the
    // full ranked registry, not only the per-turn exposed slice. Mirror that
    // contract so activation can pull tools that are not exposed yet.
    const toolCatalogByRun = new Map<string, ToolCatalogState>([
      [run.id, { allTools: catalog, exposedToolNames: new Set(knownToolNames) }],
    ]);
    const repair = new AgentRunToolCallRepair(toolCatalogByRun);

    const result = repair.handleActivateCapabilitiesCall({
      run,
      toolCall: {
        id: 'call-activate-1',
        name: 'activate_capabilities',
        arguments: { query: 'long-term memory', limit: 1 },
      },
      tools: liveTools,
      knownToolNames,
    });

    expect(result.materializedTools).toBe(1);
    expect(knownToolNames.has('memory.read')).toBe(true);
    expect(liveTools.some((entry) => entry.name === 'memory.read')).toBe(true);
    expect(result.output).toEqual(expect.objectContaining({
      status: 'ok',
      summary: expect.stringContaining('Activated'),
    }));
    const materialized = result.output.materializedTools as Array<{ name: string }>;
    expect(materialized).toHaveLength(1);
    expect(materialized[0]!.name).toBe('memory.read');
  });

  it('returns the canonical ToolExecutionFailure payload for an unknown capability family', () => {
    const repair = new AgentRunToolCallRepair();
    const knownToolNames = new Set(['read_file']);
    const liveTools = [tool('read_file', 'Read local files.')];

    const result = repair.handleActivateCapabilitiesCall({
      run: baseRun(),
      toolCall: {
        id: 'call-activate-2',
        name: 'activate_capabilities',
        arguments: { family: 'totally_unknown_family_xyz' },
      },
      tools: liveTools,
      knownToolNames,
    });

    expect(result.materializedTools).toBe(0);
    expect(knownToolNames.size).toBe(1);
    expect(isToolExecutionFailure(result.output)).toBe(true);
    expect(result.output).toEqual(expect.objectContaining({
      success: false,
      code: 'NOT_FOUND',
      recoverable: true,
    }));
  });

  it('returns the canonical VALIDATION_ERROR payload when nothing can be activated', () => {
    const repair = new AgentRunToolCallRepair();
    const emptyRun: UniversalAgentRun = { ...baseRun(), input: '' };

    const result = repair.handleActivateCapabilitiesCall({
      run: emptyRun,
      toolCall: {
        id: 'call-activate-3',
        name: 'activate_capabilities',
        arguments: {},
      },
      tools: [tool('read_file', 'Read local files.')],
      knownToolNames: new Set(['read_file']),
    });

    expect(result.materializedTools).toBe(0);
    expect(isToolExecutionFailure(result.output)).toBe(true);
    expect(result.output).toEqual(expect.objectContaining({
      success: false,
      code: 'VALIDATION_ERROR',
      recoverable: false,
    }));
  });

  it('never materializes meta-tools as activation results', () => {
    const repair = new AgentRunToolCallRepair();
    const catalog = [
      tool('zavorth_tool_catalog', 'Search the compact catalog.'),
      tool('zavorth_tool_plan', 'Plan tool usage.'),
      tool('activate_capabilities', 'Activate capabilities mid-turn.'),
      tool('memory.read', 'Read long-term memory.'),
    ];
    const knownToolNames = new Set<string>();

    const result = repair.handleActivateCapabilitiesCall({
      run: baseRun(),
      toolCall: {
        id: 'call-activate-4',
        name: 'activate_capabilities',
        arguments: { query: 'activate capabilities catalog plan tools memory', limit: 4 },
      },
      tools: [...catalog],
      knownToolNames,
    });

    const materialized = (result.output.materializedTools as Array<{ name: string }>).map((entry) => entry.name);
    expect(materialized).not.toContain('zavorth_tool_catalog');
    expect(materialized).not.toContain('zavorth_tool_plan');
    expect(materialized).not.toContain('activate_capabilities');
  });

  it('does not let always-exposed Tier-0 tools starve governed materialization (production-shaped catalog)', () => {
    const run = baseRun();
    const tier0Names = [
      'system_introspect',
      'system_config',
      'ui_extension',
      'subagent_spawn',
      'selfmod',
      'selfmod_preview',
      'selfmod_apply',
      'self_modification',
    ];
    const catalog = [
      ...tier0Names.map((name) => tool(name, `Intrinsic meta tool ${name}.`)),
      tool('web_search', 'Search the web for current information and news.'),
    ];
    // Production shape: Tier-0 tools are registered and already exposed to the
    // run; the governed recommendation is not exposed yet.
    const knownToolNames = new Set<string>(tier0Names);
    const toolCatalogByRun = new Map<string, ToolCatalogState>([
      [run.id, { allTools: catalog, exposedToolNames: new Set(knownToolNames) }],
    ]);
    const repair = new AgentRunToolCallRepair(toolCatalogByRun);
    const liveTools = catalog.filter((entry) => knownToolNames.has(entry.name));

    const result = repair.handleActivateCapabilitiesCall({
      run,
      toolCall: {
        id: 'call-activate-tier0',
        name: 'activate_capabilities',
        arguments: { query: 'search the web for current news', tools: ['web_search'] },
      },
      tools: liveTools,
      knownToolNames,
    });

    // Tier-0 tools stay reported for transparency but never consume slots.
    expect(result.output.activatedTools).toEqual(expect.arrayContaining(tier0Names));
    expect(result.materializedTools).toBe(1);
    expect(knownToolNames.has('web_search')).toBe(true);
    const materialized = (result.output.materializedTools as Array<{ name: string }>).map((entry) => entry.name);
    expect(materialized).toEqual(['web_search']);
  });
});

function tool(name: string, description = name): ToolDefinition {
  return {
    name,
    description,
    parameters: {
      type: 'object',
      properties: {},
    },
  };
}

/**
 * Lexical trap: 'art' hides inside "smart" and 'seals' inside "sealstamp",
 * so the substring ranker scores it highly for the query "generate art seals"
 * (two token hits = 8) even though it shares no whole token with the query
 * (the intent tool shares only 'generate' = 4).
 */
function lexicalTrapTool(): ToolDefinition {
  return tool(
    'moderate_separate_smart_checklist',
    'Moderate separate smart checklist sealstamp celebrations',
  );
}

/** Semantic intent match: shares the whole token 'generate' with the query. */
function semanticIntentTool(): ToolDefinition {
  return tool('image_generate', 'Generate an image');
}

function baseRun(overrides: Partial<UniversalAgentRun> = {}): UniversalAgentRun {
  return {
    id: 'run-tool-call-repair',
    traceId: 'trace-tool-call-repair',
    requestId: 'request-tool-call-repair',
    sessionId: 'session-tool-call-repair',
    userId: 'user-1',
    channel: 'cli',
    title: 'Tool call repair coverage',
    input: 'Tool call repair coverage',
    status: 'running',
    createdAt: '2026-05-31T00:00:00.000Z',
    updatedAt: '2026-05-31T00:00:00.000Z',
    summary: '',
    events: [],
    toolExposure: {
      mode: 'safe',
      summary: 'Tools exposed.',
      tools: [],
    },
    replyPorts: [],
    modelProfile: {
      providerLabel: 'test',
      modelLabel: 'test',
      routingPolicy: 'direct',
    },
    approvals: [],
    artifacts: [],
    memorySignals: [],
    metadata: {},
    ...overrides,
  };
}
