import {
  buildGeneratorDirectives,
  resolveToolSelectionStrategy,
  selectToolDefinitionsForProfile,
} from '../../../../src/domain/memory/graph/GraphRuntimeDirectives.js';
import { resolveGraphExecutionProfile } from '../../../../src/domain/memory/graph/GraphRuntimeProfileResolver.js';
import type { GraphExecutionProfile } from '../../../../src/domain/memory/graph/GraphRuntimeTypes.js';
import type { ToolDefinition } from '../../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function declared(
  name: string,
  metadata: { category: string; tags: string[]; requiredTrustLevel?: string },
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
        exposure: 'on-demand',
      },
    },
  };
}

function undeclared(name: string): ToolDefinition {
  return {
    name,
    description: `${name} legacy mock`,
    parameters: { type: 'object', properties: {} },
  };
}

function profileFor(taskKind: string, taskSubtype: string): GraphExecutionProfile {
  return resolveGraphExecutionProfile({
    taskGoal: 'declarative selection probe',
    metadata: { taskKind, taskSubtype },
    maxIterations: 1,
    maxToolRounds: 1,
    providerName: 'test-provider',
    executionIntentClassifier: asPartial({
      classify: () => ({
        taskKind,
        taskSubtype,
        responseStyle: 'direct',
        executionMode: 'graph',
        executionRoute: 'graph.general',
        confidence: 'high',
        rationale: [],
      }),
    }),
    providerStrategyService: asPartial({
      resolve: () => ({
        providerName: 'test-provider',
        modelName: null,
        allowFallback: false,
        fallbackOrder: [],
        selectionSource: 'configured',
        rationale: [],
      }),
    }),
    skillRoutingService: asPartial({
      recommend: () => ({
        primarySkill: null,
        supportingSkills: [],
        matchedBundleTags: [],
        rationale: [],
      }),
    }),
    isProviderUsable: () => true,
  });
}

describe('GraphRuntimeDirectives declarative tool curation', () => {
  it('exposes capability vocabulary only — never tool names', () => {
    for (const profile of ['general', 'research', 'research_summary', 'code_readonly', 'code_write', 'automation'] as const) {
      const directives = resolveToolSelectionStrategy(profile);
      const serialized = JSON.stringify(directives);
      expect(serialized).not.toMatch(/read_file|web_search|remote_shell|create_file|semantic_memory/);
      expect(directives.requiredTags.length).toBeGreaterThan(0);
    }
  });

  it('code review tasks select tools that DECLARE git/diff tags regardless of their names', () => {
    const profile = profileFor('code', 'review');
    const selection = selectToolDefinitionsForProfile(
      [
        undeclared('legacy_inspect'),
        declared('weird_git_thing', { category: 'vcs', tags: ['git'] }),
        declared('odd_named_differ', { category: 'vcs', tags: ['diff'] }),
        declared('arbitrary_reader', { category: 'workspace', tags: ['file', 'read'] }),
        declared('arbitrary_mutator', { category: 'workspace', tags: ['file', 'write'] }),
      ],
      profile,
    );
    const names = selection.map((tool) => tool.name);

    expect(names).toContain('weird_git_thing');
    expect(names).toContain('odd_named_differ');
    expect(names).toContain('arbitrary_reader');
    // declared mutating capability is excluded by code_readonly directives
    expect(names).not.toContain('arbitrary_mutator');
    // undeclared legacy tools stay selectable (pre-F3 parity)
    expect(names).toContain('legacy_inspect');
    // tools declaring required capabilities rank before the legacy tool
    expect(names.indexOf('legacy_inspect')).toBeGreaterThan(names.indexOf('odd_named_differ'));
  });

  it('research tasks prefer declared research capabilities and exclude declared mutation', () => {
    const profile = profileFor('research', 'web_research');
    const selection = selectToolDefinitionsForProfile(
      [
        declared('searchish_surface', { category: 'web', tags: ['web', 'search'] }),
        declared('mutating_surface', { category: 'workspace', tags: ['file', 'write', 'create'] }),
        declared('shelly_surface', { category: 'shell', tags: ['shell', 'exec'] }),
        undeclared('legacy_unknown'),
      ],
      profile,
    );
    const names = selection.map((tool) => tool.name);

    expect(names).toContain('searchish_surface');
    expect(names).toContain('legacy_unknown');
    expect(names).not.toContain('mutating_surface');
    expect(names).not.toContain('shelly_surface');
  });

  it('automation tasks rank control capabilities first by declared satisfaction', () => {
    const profile = profileFor('automation', 'navigation');
    const selection = selectToolDefinitionsForProfile(
      [
        declared('writer_surface', { category: 'workspace', tags: ['file', 'write', 'create'] }),
        declared('runner_surface', { category: 'sandbox', tags: ['sandbox', 'exec', 'automation'] }),
        declared('browser_surface', { category: 'browser', tags: ['browser', 'automation'] }),
      ],
      profile,
    );
    const names = selection.map((tool) => tool.name);

    // runner declares 3 required capabilities, browser 2, writer 1 (file).
    expect(names).toEqual(['runner_surface', 'browser_surface', 'writer_surface']);
  });

  it('generator directives describe capabilities, not tool names', () => {
    const profile = profileFor('research', 'comparison');
    const directives = buildGeneratorDirectives(profile);
    const text = directives.join('\n');

    expect(text).toMatch(/Prefer tools that declare these capabilities/);
    expect(text).not.toMatch(/web_search|read_file|remote_shell/);
  });
});
