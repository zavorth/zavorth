import { describe, expect, it } from 'vitest';
import {
  buildContextBreakdown,
  estimateTokens,
  type SessionContextWeight,
} from '../src/domain/system-prompt/index.js';

function weight(overrides: Partial<SessionContextWeight> = {}): SessionContextWeight {
  return {
    generatedAt: 1_700_000_000_000,
    model: 'zavorth-model',
    provider: 'local',
    systemPromptChars: 12_000,
    projectContextChars: 4_000,
    nonProjectContextChars: 8_000,
    turnPromptChars: 900,
    turnRuntimeContextChars: 120,
    turnModelOnlyPromptChars: 40,
    files: [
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
    ],
    skills: { promptChars: 1_600, entries: [{ name: 'arquiteto', blockChars: 1_600 }] },
    tools: {
      listChars: 700,
      schemaChars: 5_400,
      entries: [
        { name: 'read', source: 'zavorth', sourceName: null, serverName: null, summaryChars: 100, schemaChars: 500 },
      ],
      deferred: null,
    },
    composition: undefined,
    ...overrides,
  };
}

describe('estimateTokens', () => {
  it('converts characters to tokens at the shared ratio', () => {
    expect(estimateTokens(0)).toBe(0);
    expect(estimateTokens(4)).toBe(1);
    expect(estimateTokens(6)).toBe(2);
  });
});

describe('buildContextBreakdown', () => {
  it('splits a fully measured window without counting content twice', () => {
    const breakdown = buildContextBreakdown({
      weight: weight(),
      usedTokens: 24_400,
      contextLimitTokens: 200_000,
    });

    const byId = Object.fromEntries(breakdown.categories.map((category) => [category.id, category.tokens]));
    expect(byId).toEqual({
      messages: 20_050,
      files: 475,
      tools: 1_525,
      skills: 400,
      system: 1_950,
    });
    expect(breakdown.categorizedTokens).toBe(24_400);
    expect(breakdown.percentUsed).toBe(12);
    expect(breakdown.remainingTokens).toBe(175_600);
    expect(breakdown.isWarning).toBe(false);
    expect(breakdown.isCritical).toBe(false);
  });

  it('keeps a category unknown when a source size is unproven', () => {
    const unmeasuredFile = weight({
      files: [
        {
          name: 'CLAUDE.md',
          path: 'C:/work/CLAUDE.md',
          originKind: 'other',
          rootPath: null,
          missing: false,
          rawChars: 5_000,
          injectedChars: null,
          truncated: null,
          injectionStatus: 'native_unverified',
        },
      ],
    });
    const breakdown = buildContextBreakdown({
      weight: unmeasuredFile,
      usedTokens: 24_400,
      contextLimitTokens: 200_000,
    });

    const byId = Object.fromEntries(breakdown.categories.map((category) => [category.id, category.tokens]));
    expect(byId.files).toBeNull();
    expect(byId.system).toBeNull();
    expect(byId.messages).toBe(20_050);
    expect(breakdown.categorizedTokens).toBeNull();
    expect(breakdown.percentUsed).toBe(12);
  });

  it('reports no message cost when the runtime measurement contradicts the report', () => {
    const breakdown = buildContextBreakdown({
      weight: weight(),
      usedTokens: 4_000,
      contextLimitTokens: 200_000,
    });

    const [messages] = breakdown.categories;
    expect(messages?.id).toBe('messages');
    expect(messages?.tokens).toBeNull();
  });

  it('leaves usage unknown until the runtime reports both sides', () => {
    const noRuntime = buildContextBreakdown({
      weight: weight(),
      usedTokens: null,
      contextLimitTokens: 200_000,
    });
    const noLimit = buildContextBreakdown({
      weight: weight(),
      usedTokens: 24_400,
      contextLimitTokens: null,
    });

    const [messages] = noRuntime.categories;
    expect(messages?.tokens).toBeNull();
    expect(noRuntime.percentUsed).toBeNull();
    expect(noRuntime.remainingTokens).toBeNull();
    expect(noRuntime.isWarning).toBe(false);
    expect(noLimit.percentUsed).toBeNull();
    expect(noLimit.remainingTokens).toBeNull();
  });

  it('clamps the meter and raises the presentation thresholds', () => {
    const atThreshold = buildContextBreakdown({
      weight: weight(),
      usedTokens: 140_000,
      contextLimitTokens: 200_000,
    });
    const overLimit = buildContextBreakdown({
      weight: weight(),
      usedTokens: 260_000,
      contextLimitTokens: 200_000,
    });

    expect(atThreshold.percentUsed).toBe(70);
    expect(atThreshold.isWarning).toBe(true);
    expect(atThreshold.isCritical).toBe(false);
    expect(overLimit.percentUsed).toBe(100);
    expect(overLimit.remainingTokens).toBe(0);
    expect(overLimit.isCritical).toBe(true);
  });

  it('lists the entries behind each category', () => {
    const breakdown = buildContextBreakdown({
      weight: weight(),
      usedTokens: 24_400,
      contextLimitTokens: 200_000,
    });
    const byId = Object.fromEntries(breakdown.categories.map((category) => [category.id, category.entries]));

    expect(byId.files).toEqual([
      {
        key: 'C:/work/AGENTS.md',
        name: 'AGENTS.md',
        path: 'C:/work/AGENTS.md',
        source: 'agent-workspace',
        tokens: 475,
      },
    ]);
    expect(byId.tools).toEqual([
      { key: 'read', name: 'read', source: 'zavorth', tokens: 150 },
    ]);
    expect(byId.skills).toEqual([{ key: 'arquiteto', name: 'arquiteto', tokens: 400 }]);
  });
});
