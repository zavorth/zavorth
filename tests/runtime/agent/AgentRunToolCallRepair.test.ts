import {
  AgentRunToolCallRepair,
  COMPACT_TOOL_CATALOG_NAME,
  type ToolCatalogState,
} from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunToolCallRepair.js';
import type { ToolDefinition } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';
import type {
  ICapabilitySearchPort,
  ScoredCapabilityMatch,
} from '../../../src/domain/ecosystem/domain/contracts/ICapabilitySearchPort.js';
import type { UniversalAgentRun } from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

function tool(name: string, description = name): ToolDefinition {
  return {
    name,
    description,
    parameters: { type: 'object', properties: {} },
  };
}

function lexicalTrapTool(): ToolDefinition {
  return tool(
    'moderate_separate_smart_checklist',
    'Moderate separate smart checklist sealstamp celebrations',
  );
}

function semanticIntentTool(): ToolDefinition {
  return tool('image_generate', 'Generate an image');
}

function fakePort(rankings: string[]): ICapabilitySearchPort & { searchCalls: number } {
  const port = {
    searchCalls: 0,
    async search(): Promise<readonly ScoredCapabilityMatch[]> {
      port.searchCalls += 1;
      return rankings.map((capabilityId, index) => ({
        capabilityId,
        score: 1 / (index + 1),
        matchKind: 'hybrid' as const,
        provenance: 'test',
      }));
    },
    async indexCapabilities(): Promise<void> {},
  };
  return port;
}

describe('AgentRunToolCallRepair catalog ranking via ICapabilitySearchPort', () => {
  it('ranks a semantic intent match first through the default deterministic adapter', async () => {
    const repair = new AgentRunToolCallRepair();
    const ranked = await repair.rankCatalogTools(
      [lexicalTrapTool(), semanticIntentTool()],
      'generate art seals',
    );

    expect(ranked[0]?.name).toBe('image_generate');
  });

  it('keeps lexical whole-token relevance for memory queries', async () => {
    const repair = new AgentRunToolCallRepair();
    const ranked = await repair.rankCatalogTools(
      [
        tool('catalog_item_3', 'Catalog filler 3'),
        tool('memory.read', 'Read long-term memory.'),
        ...Array.from({ length: 5 }, (_, index) => tool(`catalog_item_${index}`, `Catalog filler ${index}`)),
      ],
      'long-term memory',
    );

    expect(ranked[0]?.name).toBe('memory.read');
  });

  it('delegates the ranking to the injected port and maps ids back to tools in port order', async () => {
    const port = fakePort(['git_status', 'memory.read']);
    const repair = new AgentRunToolCallRepair(undefined, { capabilitySearchPort: port });
    const ranked = await repair.rankCatalogTools(
      [tool('memory.read', 'Read long-term memory.'), tool('git_status', 'Show the working tree status.')],
      'show me the repo state',
    );

    expect(port.searchCalls).toBe(1);
    expect(ranked.map((entry) => entry.name)).toEqual(['git_status', 'memory.read']);
  });

  it('returns an EMPTY ranking when the port discards noise (relative cutoff fail-closed)', async () => {
    const port = fakePort([]);
    const repair = new AgentRunToolCallRepair(undefined, { capabilitySearchPort: port });
    const ranked = await repair.rankCatalogTools([tool('debugging', 'debugging skill')], 'zzz qqq nothing');

    expect(ranked).toEqual([]);
  });

  it('is deterministic: identical queries produce identical rankings', async () => {
    const repair = new AgentRunToolCallRepair();
    const tools = [lexicalTrapTool(), semanticIntentTool()];

    const first = await repair.rankCatalogTools(tools, 'generate art seals');
    const second = await repair.rankCatalogTools(tools, 'generate art seals');

    expect(first).toEqual(second);
  });
});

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
    toolExposure: { mode: 'safe', summary: 'Tools exposed.', tools: [] },
    replyPorts: [],
    modelProfile: { providerLabel: 'test', modelLabel: 'test', routingPolicy: 'direct' },
    approvals: [],
    artifacts: [],
    memorySignals: [],
    metadata: {},
    ...overrides,
  };
}

describe('AgentRunToolCallRepair activate_capabilities materialization', () => {
  it('materializes semantically activated catalog tools for the next native round', async () => {
    const run = baseRun();
    const catalog = [
      tool('read_file', 'Read local files.'),
      ...Array.from({ length: 14 }, (_, index) => tool(`catalog_item_${index}`, `Catalog filler ${index}`)),
      tool('memory.read', 'Read long-term memory.'),
    ];
    const liveTools = [catalog[0]!];
    const knownToolNames = new Set([catalog[0]!.name]);
    const toolCatalogByRun = new Map<string, ToolCatalogState>([
      [run.id, { allTools: catalog, exposedToolNames: new Set(knownToolNames) }],
    ]);
    const repair = new AgentRunToolCallRepair(toolCatalogByRun);

    const result = await repair.handleToolCatalogCall({
      run,
      toolCall: {
        id: 'call-activate-1',
        name: COMPACT_TOOL_CATALOG_NAME,
        arguments: { query: 'long-term memory', limit: 1 },
      },
      tools: liveTools,
      knownToolNames,
    });

    expect(result.materializedTools).toBe(1);
    expect(knownToolNames.has('memory.read')).toBe(true);
    expect(liveTools.some((entry) => entry.name === 'memory.read')).toBe(true);
    expect(result.output).toEqual(expect.objectContaining({ status: 'ok' }));
  });

  it('returns the canonical ToolExecutionFailure payload for an unknown capability family', async () => {
    const repair = new AgentRunToolCallRepair();
    const knownToolNames = new Set(['read_file']);
    const liveTools = [tool('read_file', 'Read local files.')];

    const result = await repair.handleActivateCapabilitiesCall({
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
    expect(result.output).toEqual(expect.objectContaining({
      success: false,
      code: 'NOT_FOUND',
      recoverable: true,
    }));
  });

  it('returns the canonical VALIDATION_ERROR payload when nothing can be activated', async () => {
    const repair = new AgentRunToolCallRepair();
    const emptyRun: UniversalAgentRun = { ...baseRun(), input: '' };

    const result = await repair.handleActivateCapabilitiesCall({
      run: emptyRun,
      toolCall: { id: 'call-activate-3', name: 'activate_capabilities', arguments: {} },
      tools: [tool('read_file', 'Read local files.')],
      knownToolNames: new Set(['read_file']),
    });

    expect(result.materializedTools).toBe(0);
    expect(result.output).toEqual(expect.objectContaining({
      success: false,
      code: 'VALIDATION_ERROR',
      recoverable: false,
    }));
  });

  it('never materializes meta-tools as activation results', async () => {
    const repair = new AgentRunToolCallRepair();
    const catalog = [
      tool(COMPACT_TOOL_CATALOG_NAME, 'Search the compact catalog.'),
      tool('zavorth_tool_plan', 'Plan tool usage.'),
      tool('activate_capabilities', 'Activate capabilities mid-turn.'),
      tool('memory.read', 'Read long-term memory.'),
    ];
    const knownToolNames = new Set<string>();

    const result = await repair.handleActivateCapabilitiesCall({
      run: baseRun(),
      toolCall: {
        id: 'call-activate-4',
        name: 'activate_capabilities',
        arguments: { query: 'activate capabilities catalog plan tools memory', limit: 4 },
      },
      tools: [...catalog],
      knownToolNames,
    });

    const materialized = (result.output as { materializedTools?: Array<{ name: string }> }).materializedTools ?? [];
    expect(materialized.map((entry) => entry.name)).not.toContain(COMPACT_TOOL_CATALOG_NAME);
    expect(materialized.map((entry) => entry.name)).not.toContain('zavorth_tool_plan');
    expect(materialized.map((entry) => entry.name)).not.toContain('activate_capabilities');
  });

  it('returns a reformulate diagnostic when the port discards noise (empty ranking)', async () => {
    const port = fakePort([]);
    const repair = new AgentRunToolCallRepair(undefined, { capabilitySearchPort: port });
    const run = baseRun();

    const result = await repair.handleToolCatalogCall({
      run,
      toolCall: {
        id: 'call-catalog-noise',
        name: COMPACT_TOOL_CATALOG_NAME,
        arguments: { operation: 'search', query: 'zzz qqq nothing matches' },
      },
      tools: [tool('read_file', 'Read local files.')],
      knownToolNames: new Set(['read_file']),
    });

    expect(result.materializedTools).toBe(0);
    const note = String((result.output as { note?: unknown }).note ?? '');
    expect(note).toContain('No governed tool matched');
    expect(note).toContain('refine the query intent');
    // The chain keeps running: status stays ok, nothing random injected.
    expect((result.output as { status?: unknown }).status).toBe('ok');
  });

  it('does not let always-exposed Tier-0 tools starve governed materialization (production-shaped catalog)', async () => {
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
    const knownToolNames = new Set<string>(tier0Names);
    const liveTools = catalog.filter((entry) => knownToolNames.has(entry.name));
    const toolCatalogByRun = new Map<string, ToolCatalogState>([
      [run.id, { allTools: catalog, exposedToolNames: new Set(knownToolNames) }],
    ]);
    const repair = new AgentRunToolCallRepair(toolCatalogByRun);

    const result = await repair.handleActivateCapabilitiesCall({
      run,
      toolCall: {
        id: 'call-activate-tier0',
        name: 'activate_capabilities',
        arguments: { query: 'search the web for current news', tools: ['web_search'] },
      },
      tools: liveTools,
      knownToolNames,
    });

    // Behavioral anti-starvation contract: the requested governed tool is
    // activated and materialized, and NO always-exposed Tier-0 tool consumes
    // a materialization slot. (activatedTools content is a pass-through of
    // the discovery service's recommendation list — its embedding backend was
    // swapped by the concurrent IEmbeddingProvider integration, so exact
    // Tier-0 presence in the transparency list is not asserted here.)
    expect(Array.isArray(result.output.activatedTools)).toBe(true);
    expect(result.output.activatedTools).toContain('web_search');
    expect(result.materializedTools).toBe(1);
    expect(knownToolNames.has('web_search')).toBe(true);
    const materialized = (result.output as { materializedTools?: Array<{ name: string }> }).materializedTools ?? [];
    expect(materialized.map((entry) => entry.name)).toEqual(['web_search']);
    expect(materialized.map((entry) => entry.name)).not.toContain('system_introspect');
  });
});
