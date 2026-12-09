import { describe, it, expect, beforeEach } from 'vitest';
import {
  buildSkillSlashCandidates,
  formatSkillSlashInvocation,
  normalizeSkillSlashSlug,
} from '../src/core/composer/skillSlashCommands';
import {
  $activeExecutionHarness,
  cycleExecutionHarness,
  formatHarnessPromptPrefix,
  parseHarnessPromptDirective,
  registerExecutionHarness,
  resetExecutionHarnessStoreForTests,
  setActiveExecutionHarness,
} from '../src/core/composer/executionHarnessStore';
import {
  applyHistoryRecallHit,
  extractHistoryRecallQuery,
  searchLocalSessionHistory,
} from '../src/core/composer/historyRecallHelper';
import { buildSessionBranchTreeRows } from '../src/presentation/zones/workspace/SessionBranchTreePopover';

describe('Wave 3 — Composer Intelligence (Skills-to-Slash, Harness Switcher, @history)', () => {
  beforeEach(() => {
    resetExecutionHarnessStoreForTests();
    setActiveExecutionHarness('native');
  });

  it('converts installed enabled skills into unique slash command candidates', () => {
    expect(normalizeSkillSlashSlug('Clean Code Review!')).toBe('clean-code-review');

    const candidates = buildSkillSlashCandidates(
      [
        { id: 'split', name: 'Split Conflict', enabled: true },
        { id: 'clean-code', name: 'Clean Code', description: 'Apply clean code audit', enabled: true },
        { id: 'disabled-skill', name: 'Disabled Skill', enabled: false },
      ],
      new Set(['/split', '/usage']),
    );

    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.id).toBe('/clean-code');
    expect(candidates[0]?.skillName).toBe('Clean Code');
    expect(formatSkillSlashInvocation('Clean Code', 'check src/index.ts')).toBe(
      'Use skill "Clean Code": check src/index.ts',
    );
  });

  it('cycles mid-thread execution harnesses and prefixes external harness prompts without breaking native', () => {
    expect($activeExecutionHarness.get()).toBe('native');
    expect(formatHarnessPromptPrefix('native', 'Fix failing test')).toBe('Fix failing test');

    const next1 = cycleExecutionHarness('native');
    expect(next1).toBe('claude-code');
    expect(formatHarnessPromptPrefix(next1, 'Fix failing test')).toBe('[harness:claude-code] Fix failing test');

    const next2 = cycleExecutionHarness(next1);
    expect(next2).toBe('codex');
    const next3 = cycleExecutionHarness(next2);
    expect(next3).toBe('gemini-cli');
    const backToNative = cycleExecutionHarness(next3);
    expect(backToNative).toBe('native');

    registerExecutionHarness({ id: 'custom-aider', label: 'Aider Local', shortLabel: 'Aider', source: 'custom' });
    const parsed = parseHarnessPromptDirective('[harness:custom-aider] Refactor module');
    expect(parsed.harnessId).toBe('custom-aider');
    expect(parsed.prompt).toBe('Refactor module');
  });

  it('extracts @history queries, searches local session history, and injects selected snippets', () => {
    const prompt = 'Please check @history sqlite migration';
    const match = extractHistoryRecallQuery(prompt);
    expect(match).not.toBeNull();
    expect(match?.query).toBe('sqlite migration');

    const hits = searchLocalSessionHistory(match!.query, [
      {
        id: 's1',
        title: 'Database Upgrade',
        messages: [
          { id: 'm1', role: 'user', content: 'How should we run sqlite migration safely?' },
          { id: 'm2', role: 'assistant', content: 'Use PRAGMA table_info before ALTER TABLE.' },
        ],
      },
      {
        id: 's2',
        title: 'UI Styling',
        messages: [{ id: 'm3', role: 'user', content: 'Update Tailwind spacing tokens' }],
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.sessionId).toBe('s1');

    const updated = applyHistoryRecallHit(prompt, match!, hits[0]!);
    expect(updated).toContain('[History: "Database Upgrade"]');
    expect(updated).toContain('Please check ');
    expect(updated).not.toContain('@history');
  });

  it('builds a nested session branch tree ordered from root ancestor to forked children', () => {
    const rows = buildSessionBranchTreeRows(
      [
        { id: 'root', title: 'Main Task', parentSessionId: null, messageCount: 4 },
        { id: 'fork-a', title: 'Branch A', parentSessionId: 'root', messageCount: 2 },
        { id: 'fork-b', title: 'Branch B', parentSessionId: 'fork-a', messageCount: 1 },
      ],
      'fork-b',
    );

    expect(rows.map((r) => [r.session.id, r.depth])).toEqual([
      ['root', 0],
      ['fork-a', 1],
      ['fork-b', 2],
    ]);
  });
});
