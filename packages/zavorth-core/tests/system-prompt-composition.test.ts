import { describe, expect, it } from 'vitest';
import {
  SYSTEM_PROMPT_COMPOSITION_MAX_ENTRIES,
  SYSTEM_PROMPT_COMPOSITION_MAX_STAGES,
  appendSystemPromptCompositionEntry,
  appendSystemPromptCompositionStage,
  buildSystemPromptLineage,
  classifyBootstrapInjectionDisposition,
  createSystemPromptComposition,
  normalizeSessionSystemPromptComposition,
  systemPromptScopeUnit,
  type SessionSystemPromptComposition,
} from '../src/domain/system-prompt/index.js';

const HASH = 'a'.repeat(64);

function entry(sequence: number, overrides: Record<string, unknown> = {}) {
  return {
    sequence,
    sourceId: `workspace.source-${sequence}`,
    layer: 'workspace',
    stage: 'source',
    cacheRegion: 'stable',
    disposition: 'injected',
    generatedAt: 1_700_000_000_000,
    chars: 120,
    ...overrides,
  };
}

function stage(sequence: number, overrides: Record<string, unknown> = {}) {
  return {
    sequence,
    stage: 'prompt-build',
    cacheRegion: 'dynamic',
    chars: 4_096,
    hash: HASH,
    scope: 'system-prompt',
    generatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

function composition(overrides: Partial<SessionSystemPromptComposition> = {}) {
  const entries = (overrides.entries ?? []) as SessionSystemPromptComposition['entries'];
  const stages = (overrides.stages ?? []) as SessionSystemPromptComposition['stages'];
  return {
    version: 1 as const,
    nextSequence: entries.length + stages.length + 1,
    entries,
    stages,
    omittedEntries: 0,
    omittedStages: 0,
    ...overrides,
  };
}

describe('normalizeSessionSystemPromptComposition', () => {
  it('rejects absent, malformed and unsupported records', () => {
    expect(normalizeSessionSystemPromptComposition(undefined)).toBeUndefined();
    expect(normalizeSessionSystemPromptComposition(null)).toBeUndefined();
    expect(normalizeSessionSystemPromptComposition([])).toBeUndefined();
    expect(normalizeSessionSystemPromptComposition({ version: 2 })).toBeUndefined();
    expect(
      normalizeSessionSystemPromptComposition({ ...composition(), entries: 'nope' }),
    ).toBeUndefined();
  });

  it('accepts a valid record and preserves the recorded order', () => {
    const normalized = normalizeSessionSystemPromptComposition(
      composition({ entries: [entry(1) as never, entry(3) as never], stages: [stage(2) as never] }),
    );
    expect(normalized?.entries.map((it) => it.sequence)).toEqual([1, 3]);
    expect(normalized?.stages.map((it) => it.sequence)).toEqual([2]);
    expect(normalized?.nextSequence).toBe(4);
  });

  it('rejects a duplicated sequence shared by an entry and a stage', () => {
    expect(
      normalizeSessionSystemPromptComposition(
        composition({ entries: [entry(1) as never], stages: [stage(1) as never] }),
      ),
    ).toBeUndefined();
  });

  it('rejects a sequence that collides with the next assigned value', () => {
    const collided = composition({ entries: [entry(2) as never] });
    expect(collided.nextSequence).toBe(2);
    expect(normalizeSessionSystemPromptComposition(collided)).toBeUndefined();
  });

  it('rejects a next sequence that does not account for every assigned slot', () => {
    expect(
      normalizeSessionSystemPromptComposition({
        ...composition({ entries: [entry(1) as never] }),
        nextSequence: 5,
      }),
    ).toBeUndefined();
  });

  it('rejects an identity that leaks an absolute path, is empty, too long or contains NUL', () => {
    for (const sourceId of ['C:\\secret\\path', '/etc/passwd', '   ', 'x'.repeat(161), 'a\0b']) {
      expect(
        normalizeSessionSystemPromptComposition(
          composition({ entries: [entry(1, { sourceId }) as never] }),
        ),
      ).toBeUndefined();
    }
  });

  it('rejects an invalid conflict key but keeps unknown enums bounded', () => {
    expect(
      normalizeSessionSystemPromptComposition(
        composition({ entries: [entry(1, { conflict: { key: '' } }) as never] }),
      ),
    ).toBeUndefined();

    const normalized = normalizeSessionSystemPromptComposition(
      composition({
        entries: [
          entry(1, {
            layer: 'not-a-layer',
            stage: 'not-a-stage',
            cacheRegion: 'not-a-region',
            disposition: 'not-a-disposition',
          }) as never,
        ],
      }),
    );
    expect(normalized?.entries[0]).toMatchObject({
      layer: 'other',
      stage: 'other',
      cacheRegion: 'unknown',
      disposition: 'unknown',
    });
  });

  it('requires a lowercase sha-256 digest and a declared scope on stages', () => {
    expect(
      normalizeSessionSystemPromptComposition(
        composition({ stages: [stage(1, { hash: 'ABC' }) as never] }),
      ),
    ).toBeUndefined();
    expect(
      normalizeSessionSystemPromptComposition(
        composition({ stages: [stage(1, { scope: 'provider-telepathy' }) as never] }),
      ),
    ).toBeUndefined();
  });
});

describe('append helpers', () => {
  it('assigns the shared sequence and never mutates the previous value', () => {
    const base = createSystemPromptComposition();
    const withEntry = appendSystemPromptCompositionEntry(base, {
      sourceId: 'workspace.agents',
      layer: 'workspace',
      stage: 'source',
      cacheRegion: 'stable',
      disposition: 'injected',
      generatedAt: 1,
      chars: 10,
    });
    const withStage = appendSystemPromptCompositionStage(withEntry, {
      stage: 'prompt-build',
      cacheRegion: 'dynamic',
      chars: 32,
      hash: HASH,
      scope: 'system-prompt',
      generatedAt: 2,
    });

    expect(base.entries).toHaveLength(0);
    expect(withEntry.nextSequence).toBe(2);
    expect(withStage.entries[0]?.sequence).toBe(1);
    expect(withStage.stages[0]?.sequence).toBe(2);
    expect(withStage.nextSequence).toBe(3);
  });

  it('counts overflow as omitted while the shared sequence keeps advancing', () => {
    let current = createSystemPromptComposition();
    for (let index = 0; index < SYSTEM_PROMPT_COMPOSITION_MAX_ENTRIES; index += 1) {
      current = appendSystemPromptCompositionEntry(current, {
        sourceId: `source-${index}`,
        layer: 'workspace',
        stage: 'source',
        cacheRegion: 'stable',
        disposition: 'injected',
        generatedAt: 1,
      });
    }
    const overflow = appendSystemPromptCompositionEntry(current, {
      sourceId: 'source-overflow',
      layer: 'workspace',
      stage: 'source',
      cacheRegion: 'stable',
      disposition: 'injected',
      generatedAt: 1,
    });

    expect(overflow.entries).toHaveLength(SYSTEM_PROMPT_COMPOSITION_MAX_ENTRIES);
    expect(overflow.omittedEntries).toBe(1);
    expect(overflow.nextSequence).toBe(SYSTEM_PROMPT_COMPOSITION_MAX_ENTRIES + 2);
    expect(normalizeSessionSystemPromptComposition(overflow)).toBeDefined();
  });

  it('counts stage overflow the same way', () => {
    let current = createSystemPromptComposition();
    for (let index = 0; index < SYSTEM_PROMPT_COMPOSITION_MAX_STAGES; index += 1) {
      current = appendSystemPromptCompositionStage(current, {
        stage: 'prompt-build',
        cacheRegion: 'dynamic',
        chars: index,
        hash: HASH,
        scope: 'system-prompt',
        generatedAt: 1,
      });
    }
    const overflow = appendSystemPromptCompositionStage(current, {
      stage: 'prompt-build',
      cacheRegion: 'dynamic',
      chars: 0,
      hash: HASH,
      scope: 'system-prompt',
      generatedAt: 1,
    });

    expect(overflow.stages).toHaveLength(SYSTEM_PROMPT_COMPOSITION_MAX_STAGES);
    expect(overflow.omittedStages).toBe(1);
  });

  it('refuses to append onto a corrupt composition instead of repairing it', () => {
    expect(() =>
      appendSystemPromptCompositionEntry(
        { ...createSystemPromptComposition(), nextSequence: 99 },
        {
          sourceId: 'source',
          layer: 'workspace',
          stage: 'source',
          cacheRegion: 'stable',
          disposition: 'injected',
          generatedAt: 1,
        },
      ),
    ).toThrow(TypeError);
  });
});

describe('classifyBootstrapInjectionDisposition', () => {
  it('classifies measured facts and keeps unproven injection unknown', () => {
    expect(classifyBootstrapInjectionDisposition({ missing: true })).toBe('missing');
    expect(
      classifyBootstrapInjectionDisposition({ missing: false, rawChars: 0, injectedChars: 0 }),
    ).toBe('excluded');
    expect(
      classifyBootstrapInjectionDisposition({ missing: false, rawChars: 10, injectedChars: 0 }),
    ).toBe('dropped');
    expect(
      classifyBootstrapInjectionDisposition({ missing: false, rawChars: 10, injectedChars: 4 }),
    ).toBe('truncated');
    expect(
      classifyBootstrapInjectionDisposition({ missing: false, rawChars: 10, injectedChars: 10 }),
    ).toBe('injected');
    expect(
      classifyBootstrapInjectionDisposition({
        injectionStatus: 'native_unverified',
        missing: false,
        rawChars: 10,
        injectedChars: 10,
      }),
    ).toBe('unknown');
    expect(classifyBootstrapInjectionDisposition({})).toBe('unknown');
  });
});

describe('buildSystemPromptLineage', () => {
  it('reports unknown for unreadable data without inventing rows', () => {
    expect(buildSystemPromptLineage(undefined)).toEqual({
      known: false,
      entries: [],
      stages: [],
      omittedEntries: 0,
      omittedStages: 0,
    });
  });

  it('exposes the full hash and a null winner when the conflict has none', () => {
    const lineage = buildSystemPromptLineage(
      composition({
        entries: [entry(1, { conflict: { key: 'persona.shared', outcome: 'overridden' } }) as never],
        stages: [stage(2) as never],
      }),
    );

    expect(lineage.known).toBe(true);
    expect(lineage.entries[0]?.conflict).toEqual({
      key: 'persona.shared',
      outcome: 'overridden',
      winnerSourceId: null,
    });
    expect(lineage.stages[0]?.hash).toBe(HASH);
  });

  it('keeps a missing size as null instead of zero', () => {
    const lineage = buildSystemPromptLineage(
      composition({ entries: [entry(1, { chars: undefined }) as never] }),
    );
    expect(lineage.entries[0]?.chars).toBeNull();
  });
});

describe('systemPromptScopeUnit', () => {
  it('weighs provider boundary scopes in bytes and logical prompts in characters', () => {
    expect(systemPromptScopeUnit('system-prompt')).toBe('chars');
    expect(systemPromptScopeUnit('cli-system-prompt')).toBe('chars');
    expect(systemPromptScopeUnit('provider-request-payload')).toBe('bytes');
    expect(systemPromptScopeUnit('provider-wire-body')).toBe('bytes');
  });
});
