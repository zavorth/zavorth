import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { AgentRunToolResolver } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunToolResolver.js';
import {
  setPrismUiEnabled,
  setSurfacePreferencesFileOverride,
} from '../../../src/domain/surface/application/services/SurfacePreferencesStore.js';
import { ToolEffectRegistry } from '../../../src/domain/ecosystem/tools/governance/ToolEffectRegistry.js';
import type { ToolDefinition } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';
import type {
  UniversalAgentRequest,
  UniversalAgentRun,
} from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function declarative(
  name: string,
  metadata: { category: string; tags: string[]; requiredTrustLevel?: string; exposure?: string },
): ToolDefinition {
  return {
    name,
    description: `${name} declarative mock`,
    parameters: { type: 'object', properties: {} },
    metadata: {
      declarative: {
        category: metadata.category,
        requiredTrustLevel: (metadata.requiredTrustLevel ?? 'read_only') as 'read_only',
        tags: metadata.tags,
        exposure: (metadata.exposure ?? 'on-demand') as 'on-demand',
      },
    },
  };
}

function legacy(name: string): ToolDefinition {
  return {
    name,
    description: `${name} legacy mock`,
    parameters: { type: 'object', properties: {} },
  };
}

function run(overrides: Partial<UniversalAgentRun> = {}): UniversalAgentRun {
  return {
    id: 'run-declarative-resolver',
    traceId: 'trace-1',
    requestId: 'request-1',
    sessionId: 'session-1',
    userId: 'user-1',
    channel: 'cli',
    title: 'Declarative resolver',
    input: 'Declarative resolver',
    status: 'running',
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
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
  } as UniversalAgentRun;
}

function request(overrides: Partial<UniversalAgentRequest> = {}): UniversalAgentRequest {
  return {
    userId: 'user-1',
    channel: 'cli',
    text: 'declarative crossing probe',
    requestedTools: [],
    ...overrides,
  } as UniversalAgentRequest;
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

describe('AgentRunToolResolver declarative crossing (F3)', () => {
  it('trust gating: a system_admin tool is invisible in a read_only session and visible in an overlord session', () => {
    const adminTool = declarative('arbitrary_host_surface', {
      category: 'system',
      tags: ['exec', 'host'],
      requiredTrustLevel: 'system_admin',
    });
    const readOnlyTool = declarative('arbitrary_reader_surface', {
      category: 'workspace',
      tags: ['file', 'read'],
    });

    // read_only: honest default when the run carries no posture channel. The
    // operator-approved admin surface STILL stays hidden — trust gating is
    // fail-closed and precedes every exposure path.
    const lowTrust = buildResolver(
      [adminTool, readOnlyTool],
      ['arbitrary_host_surface', 'arbitrary_reader_surface'],
    );
    const lowTrustRun = run();
    const exposedLow = lowTrust.resolver.resolveNativeTools(lowTrustRun, request());
    const exposedLowNames = exposedLow.map((tool) => tool.name);

    expect(exposedLowNames).toContain('arbitrary_reader_surface');
    expect(exposedLowNames).not.toContain('arbitrary_host_surface');

    // fail-closed: the trust-blocked tool stays listable in the catalog with
    // its requirement, but is absent from the exposed set.
    const catalogLow = lowTrust.toolCatalogByRun.get(lowTrustRun.id);
    expect(catalogLow.allTools.map((tool: ToolDefinition) => tool.name)).toContain('arbitrary_host_surface');
    expect(catalogLow.exposedToolNames.has('arbitrary_host_surface')).toBe(false);
    expect(catalogLow.trustRequirements['arbitrary_host_surface']).toBe('system_admin');
    expect(catalogLow.sessionTrustLevel).toBe('read_only');

    // overlord posture widens the session trust: the same approved surface
    // now passes the gate and is exposed.
    const highTrust = buildResolver(
      [adminTool, readOnlyTool],
      ['arbitrary_host_surface', 'arbitrary_reader_surface'],
    );
    const highTrustRun = run({ metadata: { trustSlider: { level: 'overlord' } } });
    const exposedHigh = highTrust.resolver.resolveNativeTools(highTrustRun, request());

    expect(exposedHigh.map((tool) => tool.name)).toContain('arbitrary_host_surface');
  });

  it('trust gating: undeclared tools remain selectable in a read_only session (pre-F3 parity)', () => {
    const legacyTool = legacy('legacy_reader_surface');
    const { resolver } = buildResolver([legacyTool], ['legacy_reader_surface']);

    const exposed = resolver.resolveNativeTools(run(), request());
    expect(exposed.map((tool) => tool.name)).toContain('legacy_reader_surface');
  });

  it('always-exposed: a tool declaring exposure "always" is exposed in every profile without any nominal list', () => {
    for (const envProfile of [undefined, 'daily-ops', 'full']) {
      const alwaysTool = declarative('weird_always_surface_xyz', {
        category: 'meta',
        tags: ['introspect'],
        exposure: 'always',
      });
      const { resolver } = buildResolver([alwaysTool]);

      const exposed = resolver.resolveNativeTools(
        run(),
        request({ metadata: { toolExposureProfile: envProfile } }),
      );
      expect(exposed.map((tool) => tool.name)).toContain('weird_always_surface_xyz');
    }
  });

  it('task-kind crossing: code review ranking prefers tools declaring git/diff tags regardless of name', () => {
    const gitTool = declarative('weird_git_surface', { category: 'vcs', tags: ['git'] });
    const diffTool = declarative('odd_diff_surface', { category: 'vcs', tags: ['diff'] });
    const unrelated = declarative('voice_surface', { category: 'voice', tags: ['voice'] });
    const legacyTool = legacy('legacy_rank_surface');

    const { resolver } = buildResolver([]);
    const reviewRun = run({ metadata: { taskKind: 'code', taskSubtype: 'review' } });
    const ranked = resolver.rankNativeTools(
      [unrelated, legacyTool, gitTool, diffTool],
      reviewRun,
      request(),
      'daily-ops',
    );

    // Declarative satisfaction of the review task's required capabilities
    // (git, diff) outranks tools that declare none; ties keep input order
    // (deterministic stable sort).
    expect(ranked.map((tool) => tool.name)).toEqual([
      'weird_git_surface',
      'odd_diff_surface',
      'voice_surface',
      'legacy_rank_surface',
    ]);
  });

  it('web_search declared exposure:always is exposed by default and hidden only on explicit opt-out (ADR-058)', () => {
    const webSearch = declarative('web_search', {
      category: 'web-search',
      tags: ['web', 'search', 'network'],
      exposure: 'always',
    });

    const exposed = buildResolver([webSearch]);
    const exposedNames = exposed.resolver.resolveNativeTools(run(), request()).map((tool) => tool.name);
    expect(exposedNames).toContain('web_search');

    const optedOut = buildResolver([webSearch]);
    const optedOutNames = optedOut.resolver.resolveNativeTools(
      run(),
      request({ metadata: { webSearchEnabled: false } }),
    ).map((tool) => tool.name);
    expect(optedOutNames).not.toContain('web_search');
  });

  it('session trust resolution reads posture channels and defaults honestly', () => {
    const { resolver } = buildResolver([]);

    expect(resolver.resolveSessionTrustLevel(run(), request()).level).toBe('read_only');
    expect(resolver.resolveSessionTrustLevel(run(), request()).source).toBe('default-no-posture');
    expect(
      resolver.resolveSessionTrustLevel(run({ metadata: { trustMode: 'collaborator' } }), request()).level,
    ).toBe('workspace_write');
    expect(
      resolver.resolveSessionTrustLevel(run({ metadata: { trustSlider: { level: 'overlord' } } }), request()).level,
    ).toBe('system_admin');
    expect(
      resolver.resolveSessionTrustLevel(
        run(),
        request({ metadata: { trustSliderLevel: 'overlord' } }),
      ).level,
    ).toBe('system_admin');
  });

  it('intent-requested write tool survives the exposure cap filled by always-exposed tools', () => {
    const alwaysTools = Array.from({ length: 12 }, (_, index) => declarative(`always_surface_${index}`, {
      category: 'meta',
      tags: ['introspect'],
      exposure: 'always',
    }));
    const writeTool = declarative('pseudo_purge', {
      category: 'workspace',
      tags: ['write'],
      requiredTrustLevel: 'workspace_write',
      exposure: 'on-demand',
    });
    const { resolver } = buildResolver([...alwaysTools, writeTool], ['pseudo_purge']);

    const exposed = resolver.resolveNativeTools(
      run({ metadata: { trustMode: 'collaborator' } }),
      request({ requestedTools: ['pseudo_purge'] }),
    );

    expect(exposed.map((tool) => tool.name)).toContain('pseudo_purge');
  });

  it('declared workspace_write tool is exposed in a collaborator session without explicit intent', () => {
    const writeTool = declarative('pseudo_create_file', {
      category: 'filesystem',
      tags: ['file', 'write'],
      requiredTrustLevel: 'workspace_write',
      exposure: 'on-demand',
    });
    const { resolver } = buildResolver([writeTool]);

    const collaboratorNames = resolver.resolveNativeTools(
      run({ metadata: { trustMode: 'collaborator' } }),
      request(),
    ).map((tool) => tool.name);
    expect(collaboratorNames).toContain('pseudo_create_file');

    const readOnlyNames = resolver.resolveNativeTools(run(), request()).map((tool) => tool.name);
    expect(readOnlyNames).not.toContain('pseudo_create_file');
  });

  it('surface preference: disabling PrismUI removes zavorth_show_widget even though it is always exposed', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-prism-pref-'));
    setSurfacePreferencesFileOverride(path.join(dir, 'surface-preferences.json'));
    try {
      const widgetTool = declarative('zavorth_show_widget', {
        category: 'ui',
        tags: ['prism', 'widget'],
        exposure: 'always',
      });
      const readerTool = declarative('arbitrary_reader_surface', {
        category: 'workspace',
        tags: ['file', 'read'],
      });

      setPrismUiEnabled(true);
      const enabled = buildResolver([widgetTool, readerTool], ['zavorth_show_widget', 'arbitrary_reader_surface']);
      expect(enabled.resolver.resolveNativeTools(run(), request()).map((tool) => tool.name))
        .toContain('zavorth_show_widget');

      setPrismUiEnabled(false);
      const disabled = buildResolver([widgetTool, readerTool], ['zavorth_show_widget', 'arbitrary_reader_surface']);
      const disabledNames = disabled.resolver.resolveNativeTools(run(), request()).map((tool) => tool.name);
      expect(disabledNames).not.toContain('zavorth_show_widget');
      expect(disabledNames).toContain('arbitrary_reader_surface');
    } finally {
      setSurfacePreferencesFileOverride(null);
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
