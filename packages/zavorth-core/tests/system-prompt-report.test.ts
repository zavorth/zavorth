import { describe, expect, it } from 'vitest';
import {
  SESSION_CONTEXT_WEIGHT_MAX_FILES,
  SESSION_CONTEXT_WEIGHT_MAX_TOOLS,
  buildSessionContextWeight,
} from '../src/domain/system-prompt/index.js';

const GENERATED_AT = 1_700_000_000_000;

function report(overrides: Record<string, unknown> = {}) {
  return {
    source: 'run',
    generatedAt: GENERATED_AT,
    model: 'zavorth-model',
    provider: 'local',
    systemPrompt: {
      chars: 12_000,
      projectContextChars: 4_000,
      nonProjectContextChars: 8_000,
    },
    currentTurn: {
      kind: 'user_request',
      promptChars: 900,
      runtimeContextChars: 120,
      modelOnlyPromptChars: 40,
    },
    injectedWorkspaceFiles: [
      {
        name: 'AGENTS.md',
        path: 'C:/work/AGENTS.md',
        origin: { kind: 'agent-workspace', rootPath: 'C:/work' },
        missing: false,
        rawChars: 2_000,
        injectionStatus: 'verified',
        injectedChars: 1_900,
        truncated: false,
      },
    ],
    skills: {
      promptChars: 1_600,
      entries: [{ name: 'arquiteto', blockChars: 1_600 }],
    },
    tools: {
      listChars: 700,
      schemaChars: 5_400,
      entries: [
        {
          name: 'read',
          source: 'zavorth',
          summaryChars: 120,
          schemaChars: 600,
        },
      ],
      deferred: {
        schemaChars: 2_400,
        entries: [
          {
            name: 'browser.preview',
            source: 'mcp',
            serverName: 'browser',
            schemaChars: 2_400,
          },
        ],
      },
    },
    ...overrides,
  };
}

describe('buildSessionContextWeight', () => {
  it('reads a complete recorded report', () => {
    const weight = buildSessionContextWeight(report());

    expect(weight).toBeDefined();
    expect(weight?.generatedAt).toBe(GENERATED_AT);
    expect(weight?.model).toBe('zavorth-model');
    expect(weight?.provider).toBe('local');
    expect(weight?.systemPromptChars).toBe(12_000);
    expect(weight?.projectContextChars).toBe(4_000);
    expect(weight?.nonProjectContextChars).toBe(8_000);
    expect(weight?.turnPromptChars).toBe(900);
    expect(weight?.turnRuntimeContextChars).toBe(120);
    expect(weight?.turnModelOnlyPromptChars).toBe(40);
    expect(weight?.files).toEqual([
      {
        name: 'AGENTS.md',
        path: 'C:/work/AGENTS.md',
        originKind: 'agent-workspace',
        rootPath: 'C:/work',
        missing: false,
        rawChars: 2_000,
        injectedChars: 1_900,
        truncated: false,
        injectionStatus: 'verified',
      },
    ]);
    expect(weight?.skills).toEqual({
      promptChars: 1_600,
      entries: [{ name: 'arquiteto', blockChars: 1_600 }],
    });
    expect(weight?.tools).toEqual({
      listChars: 700,
      schemaChars: 5_400,
      entries: [
        {
          name: 'read',
          source: 'zavorth',
          sourceName: null,
          serverName: null,
          summaryChars: 120,
          schemaChars: 600,
        },
      ],
      deferred: {
        schemaChars: 2_400,
        entries: [
          {
            name: 'browser.preview',
            source: 'mcp',
            sourceName: null,
            serverName: 'browser',
            schemaChars: 2_400,
          },
        ],
      },
    });
  });

  it('rejects payloads whose core measurement is absent', () => {
    expect(buildSessionContextWeight(undefined)).toBeUndefined();
    expect(buildSessionContextWeight(null)).toBeUndefined();
    expect(buildSessionContextWeight('report')).toBeUndefined();
    expect(buildSessionContextWeight([])).toBeUndefined();
    expect(buildSessionContextWeight(report({ systemPrompt: undefined }))).toBeUndefined();
    expect(buildSessionContextWeight(report({ generatedAt: undefined }))).toBeUndefined();
    expect(buildSessionContextWeight(report({ generatedAt: Number.NaN }))).toBeUndefined();
    expect(
      buildSessionContextWeight(
        report({ systemPrompt: { chars: -1, projectContextChars: 0, nonProjectContextChars: 0 } }),
      ),
    ).toBeUndefined();
    expect(
      buildSessionContextWeight(
        report({ systemPrompt: { chars: 10.5, projectContextChars: 0, nonProjectContextChars: 0 } }),
      ),
    ).toBeUndefined();
  });

  it('keeps an unmeasured aggregate unknown instead of reporting zero', () => {
    const weight = buildSessionContextWeight(
      report({
        systemPrompt: { chars: 900 },
        currentTurn: undefined,
        skills: {},
        tools: {},
      }),
    );

    expect(weight).toBeDefined();
    expect(weight?.systemPromptChars).toBe(900);
    expect(weight?.projectContextChars).toBeNull();
    expect(weight?.nonProjectContextChars).toBeNull();
    expect(weight?.turnPromptChars).toBeNull();
    expect(weight?.skills.promptChars).toBeNull();
    expect(weight?.tools.listChars).toBeNull();
    expect(weight?.tools.schemaChars).toBeNull();
    expect(weight?.tools.deferred).toBeNull();
  });

  it('preserves the native-unverified marker instead of folding it into zero', () => {
    const weight = buildSessionContextWeight(
      report({
        injectedWorkspaceFiles: [
          {
            name: 'CLAUDE.md',
            path: 'C:/work/CLAUDE.md',
            missing: false,
            rawChars: 5_000,
            injectionStatus: 'native_unverified',
            injectedChars: null,
            truncated: null,
          },
        ],
      }),
    );

    expect(weight?.files[0]).toEqual({
      name: 'CLAUDE.md',
      path: 'C:/work/CLAUDE.md',
      originKind: 'other',
      rootPath: null,
      missing: false,
      rawChars: 5_000,
      injectedChars: null,
      truncated: null,
      injectionStatus: 'native_unverified',
    });
  });

  it('skips unreadable entries without discarding the readable ones', () => {
    const weight = buildSessionContextWeight(
      report({
        injectedWorkspaceFiles: [
          { name: 'ok.md', path: 'C:/ok.md', missing: false, rawChars: 400 },
          { name: 'broken.md', rawChars: 10 },
          'not-a-file',
        ],
        skills: {
          promptChars: 100,
          entries: [{ name: 'kept', blockChars: 100 }, { name: 'no-size' }],
        },
        tools: {
          listChars: 10,
          schemaChars: 20,
          entries: [{ name: 'kept', summaryChars: 1, schemaChars: 2 }, { name: 'no-schema' }],
        },
      }),
    );

    expect(weight?.files.map((file) => file.name)).toEqual(['ok.md']);
    expect(weight?.skills.entries.map((skill) => skill.name)).toEqual(['kept']);
    expect(weight?.tools.entries.map((tool) => tool.name)).toEqual(['kept']);
  });

  it('drops an oversized list instead of rendering unbounded detail', () => {
    const oversizedFiles = Array.from({ length: SESSION_CONTEXT_WEIGHT_MAX_FILES + 1 }, (_value, index) => ({
      name: `file-${index}.md`,
      path: `C:/file-${index}.md`,
      missing: false,
      rawChars: 10,
    }));
    const oversizedTools = Array.from({ length: SESSION_CONTEXT_WEIGHT_MAX_TOOLS + 1 }, (_value, index) => ({
      name: `tool-${index}`,
      summaryChars: 1,
      schemaChars: 1,
    }));

    const weight = buildSessionContextWeight(
      report({
        injectedWorkspaceFiles: oversizedFiles,
        tools: { listChars: 1, schemaChars: 1, entries: oversizedTools },
      }),
    );

    expect(weight?.files).toEqual([]);
    expect(weight?.tools.entries).toEqual([]);
  });

  it('defaults an unknown tool source to the built-in catalog', () => {
    const weight = buildSessionContextWeight(
      report({
        tools: {
          listChars: 1,
          schemaChars: 1,
          entries: [{ name: 'legacy', summaryChars: 1, schemaChars: 1 }],
        },
      }),
    );

    expect(weight?.tools.entries[0]?.source).toBe('zavorth');
  });

  it('attaches the composition only when it is readable', () => {
    const playableComposition = {
      version: 1,
      nextSequence: 2,
      entries: [
        {
          sequence: 1,
          sourceId: 'workspace.agents',
          layer: 'workspace',
          stage: 'source',
          cacheRegion: 'stable',
          disposition: 'injected',
          generatedAt: GENERATED_AT,
          chars: 1_900,
        },
      ],
      stages: [],
      omittedEntries: 0,
      omittedStages: 0,
    };

    const withComposition = buildSessionContextWeight(
      report({ composition: playableComposition }),
    );
    const withBrokenComposition = buildSessionContextWeight(
      report({ composition: { version: 2 } }),
    );

    expect(withComposition?.composition?.entries).toHaveLength(1);
    expect(withBrokenComposition?.composition).toBeUndefined();
  });
});
