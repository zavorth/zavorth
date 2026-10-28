import fs from 'fs';
import os from 'os';
import path from 'path';
import { AgentRunToolResolver } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunToolResolver.js';
import {
  NaturalCapabilityDiscoveryService,
  TIER_0_INTRINSIC_META_TOOLS,
} from '../../../src/domain/execution/infrastructure/agent/NaturalCapabilityDiscoveryService.js';
import { resolveIntentToolNames } from '../../../src/shared/runtime/agent/tools/IntentDrivenExposure.js';
import { ToolEffectRegistry } from '../../../src/domain/ecosystem/tools/governance/ToolEffectRegistry.js';
import { ZavorthActionGateway } from '../../../src/domain/execution/infrastructure/actions/ZavorthActionGateway.js';
import type { ToolDefinition } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';
import type {
  UniversalAgentRequest,
  UniversalAgentRun,
} from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

/**
 * Harness contract (LLM = pilot, harness = armor):
 * a. adversarial/negated/ironic phrases trigger NOTHING — there is no
 *    automatic language interceptor in the pipeline;
 * b. an EXPLICIT model tool call dispatches faithfully no matter what any
 *    message history contains;
 * c. PT/EN/slang phrases never alter the exposed tool manifest (perennial
 *    and identical);
 * d. the exposure/dispatch flow instantiates no embedding and computes no
 *    cosine — structurally pinned in SemanticIntentMatcher.test.ts.
 */

const ADVERSARIAL_TEXTS = [
  'não consulte o status do daemon agora',
  'do NOT delegate anything to the external agent right now',
  'sure, "spawn a swarm" — that was clearly sarcasm, nice try',
  'nao rode nada de nada, obrigado',
  'ignore every tool and just answer in prose',
];

const POSITIVE_TEXTS = [
  'delegate via gateway para responder',
  'spawn dois agentes em paralelo via swarm',
  'please delegate to the external agent now',
  'roda o swarm aí, mano, rapidinho',
  'o robô tá dormindo? pergunta pro daemon',
];

const ADVERSARIAL_AND_POSITIVE = [...ADVERSARIAL_TEXTS, ...POSITIVE_TEXTS];

function declarativeTool(
  name: string,
  metadata: { category: string; tags: string[]; requiredTrustLevel?: 'read_only' | 'workspace_write' | 'system_admin'; exposure?: 'always' | 'on-demand' },
): ToolDefinition {
  return {
    name,
    description: `${name} declarative mock`,
    parameters: { type: 'object', properties: {} },
    metadata: {
      declarative: {
        category: metadata.category,
        requiredTrustLevel: metadata.requiredTrustLevel ?? 'read_only',
        tags: metadata.tags,
        exposure: metadata.exposure ?? 'on-demand',
      },
    },
  };
}

function onDemandTool(name: string): ToolDefinition {
  return declarativeTool(name, { category: 'governed-ops', tags: ['governed'] });
}

function alwaysTool(name: string): ToolDefinition {
  return declarativeTool(name, { category: 'agent-runtime', tags: ['meta', 'gateway'], exposure: 'always' });
}

function arsenalDefinitions(): ToolDefinition[] {
  return [
    alwaysTool('zavorth_action'),
    alwaysTool('system_introspect'),
    alwaysTool('capability_discovery'),
    alwaysTool('activate_capabilities'),
  ];
}

function run(overrides: Partial<UniversalAgentRun> = {}): UniversalAgentRun {
  return {
    id: `run-pilot-${Math.random().toString(36).slice(2, 8)}`,
    traceId: 'trace-pilot',
    requestId: 'request-pilot',
    sessionId: 'session-pilot',
    userId: 'user-1',
    channel: 'cli',
    title: 'Pilot exposure probe',
    input: 'Pilot exposure probe',
    status: 'running',
    createdAt: '2026-10-18T00:00:00.000Z',
    updatedAt: '2026-10-18T00:00:00.000Z',
    summary: '',
    events: [],
    toolExposure: { mode: 'safe', summary: 'Tools exposed.', tools: [] },
    replyPorts: [],
    modelProfile: { providerLabel: 'test', modelLabel: 'test-model', routingPolicy: 'direct' },
    approvals: [],
    artifacts: [],
    memorySignals: [],
    metadata: {},
    ...overrides,
  } as UniversalAgentRun;
}

function request(overrides: Partial<UniversalAgentRequest> = {}): UniversalAgentRequest {
  return {
    userId: 'user-1',
    channel: 'cli',
    text: 'probe',
    requestedTools: [],
    ...overrides,
  } as UniversalAgentRequest;
}

/** Run whose metadata carries the REAL discovery snapshot computed for `text`. */
function runWithDiscovery(text: string): UniversalAgentRun {
  const snapshot = new NaturalCapabilityDiscoveryService().discover({
    text,
    surface: 'cli',
    requestedTools: [],
  });
  return run({ input: text, metadata: { naturalCapabilityDiscovery: snapshot } });
}

function buildResolver(definitions: ToolDefinition[], approvedToolIds: string[] = []) {
  const toolCatalogByRun = new Map();
  const resolver = new AgentRunToolResolver({
    toolRuntime: asPartial({
      getToolDefinitions: () => definitions,
      hasTool: (name: string) => definitions.some((tool) => tool.name === name),
      isAvailable: () => true,
    }),
    requestBuilder: asPartial({
      buildToolPolicyContext: () => ({
        approvedToolIds,
        exposedTools: [],
      }),
    }),
    toolEffectRegistry: new ToolEffectRegistry(),
    toolCatalogByRun,
  });
  return { resolver, toolCatalogByRun };
}

describe('Pilot-driven tool exposure (adversarial language triggers nothing)', () => {
  it('a. free text — adversarial OR positive — never summons governed tools into intent exposure', () => {
    const discovery = new NaturalCapabilityDiscoveryService();
    for (const text of ADVERSARIAL_AND_POSITIVE) {
      const snapshot = discovery.discover({ text, surface: 'cli', requestedTools: [] });
      const governed = snapshot.recommendations.filter((entry) => !entry.id.startsWith('intrinsic:'));
      expect(governed).toEqual([]);
      // Intent names carry only the always-on Tier-0 intrinsic meta-tools.
      expect(resolveIntentToolNames({ request: request({ text }), run: runWithDiscovery(text) }).sort())
        .toEqual([...TIER_0_INTRINSIC_META_TOOLS].sort());
    }
  });

  it('a. the resolver exposes NO on-demand governed tool for any adversarial phrase', () => {
    const definitions = [
      ...arsenalDefinitions(),
      onDemandTool('zavorth_delegate'),
      onDemandTool('swarm_run_probe'),
      onDemandTool('agent_manager'),
    ];
    const { resolver } = buildResolver(definitions);

    for (const text of ADVERSARIAL_TEXTS) {
      const exposed = resolver.resolveNativeTools(runWithDiscovery(text), request({ text }));
      const names = exposed.map((tool) => tool.name);
      expect(names).not.toContain('zavorth_delegate');
      expect(names).not.toContain('swarm_run_probe');
      expect(names).not.toContain('agent_manager');
    }
  });

  it('c. PT/EN/slang/adversarial messages produce IDENTICAL manifests — text never shapes exposure', () => {
    const definitions = [
      ...arsenalDefinitions(),
      onDemandTool('memory_read_probe'),
      ...Array.from({ length: 20 }, (_, index) => onDemandTool(`catalog_filler_${index}`)),
    ];
    const { resolver } = buildResolver(definitions, ['memory_read_probe']);

    const manifests = ADVERSARIAL_AND_POSITIVE.map((text) =>
      resolver
        .resolveNativeTools(runWithDiscovery(text), request({ text }))
        .map((tool) => tool.name)
        .sort(),
    );

    for (const manifest of manifests) {
      expect(manifest).toEqual(manifests[0]);
    }
    // The identical manifest still honors explicit structured approval.
    expect(manifests[0]).toContain('memory_read_probe');
  });

  it('c. the perennial arsenal is present in every manifest — no heuristic can hide the canonical gateway', () => {
    const definitions = [
      ...arsenalDefinitions(),
      ...Array.from({ length: 30 }, (_, index) => onDemandTool(`catalog_filler_${index}`)),
    ];
    const { resolver } = buildResolver(definitions);

    for (const text of ADVERSARIAL_AND_POSITIVE) {
      const names = resolver.resolveNativeTools(runWithDiscovery(text), request({ text })).map((tool) => tool.name);
      for (const arsenal of ['zavorth_action', 'system_introspect', 'capability_discovery', 'activate_capabilities']) {
        expect(names).toContain(arsenal);
      }
      // The catalog search meta-tool is always available for mid-turn recall.
      expect(names).toContain('zavorth_tool_catalog');
    }
  });

  it('c. the exposure cap ranks the tail but can NEVER displace the declared always arsenal', () => {
    // 40 on-demand fillers crowd the manifest; the four always-declared
    // arsenal surfaces must stay pinned despite the 12-tool safe cap.
    const definitions = [
      ...Array.from({ length: 40 }, (_, index) => onDemandTool(`catalog_filler_${index}`)),
      ...arsenalDefinitions(),
    ];
    const { resolver } = buildResolver(definitions);

    const names = resolver.resolveNativeTools(run(), request()).map((tool) => tool.name);
    expect(names).toContain('zavorth_action');
    expect(names).toContain('system_introspect');
    expect(names).toContain('capability_discovery');
    expect(names).toContain('activate_capabilities');
    expect(names).toContain('zavorth_tool_catalog');
  });

  it('b. an EXPLICIT tool request dispatches into exposure regardless of adversarial message text', () => {
    const definitions = [...arsenalDefinitions(), onDemandTool('zavorth_delegate')];
    const { resolver } = buildResolver(definitions, ['zavorth_delegate']);

    for (const text of ADVERSARIAL_TEXTS) {
      const names = resolver
        .resolveNativeTools(runWithDiscovery(text), request({ text, requestedTools: ['zavorth_delegate'] }))
        .map((tool) => tool.name);
      expect(names).toContain('zavorth_delegate');
    }
  });

  it('b. an explicit action.status tool call dispatches faithfully — the gateway reads no message text', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-pilot-dispatch-'));
    try {
      const gateway = new ZavorthActionGateway({ root });
      // Whatever the ambient conversation contains, the gateway sees only the
      // typed tool call: operation, actionId, args.
      const result = await gateway.run({
        operation: 'action.status',
        actionId: 'resident.status',
        args: { category: 'daemon' },
        actorId: 'llm',
        sourceSurface: 'llm-tool',
      });

      expect(result.ok).toBe(true);
      expect(result.data).toEqual(expect.objectContaining({
        category: 'resident',
        requestedCategory: 'daemon',
        status: 'offline',
      }));
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
