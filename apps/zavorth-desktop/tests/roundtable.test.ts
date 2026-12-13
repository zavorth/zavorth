import { describe, expect, it } from 'vitest';
import { buildRoundtablePrompt } from '../src/core/session/roundtablePrompt';

describe('Wave E3 buildRoundtablePrompt', () => {
  it('returns empty string for blank topics', () => {
    expect(buildRoundtablePrompt('   ')).toBe('');
  });

  it('uses actual room participants when 2+ participants are present', () => {
    const prompt = buildRoundtablePrompt('Should we migrate to SQLite WAL?', [
      { name: 'Architect', role: 'systems' },
      { name: 'Critic', role: 'reliability' },
    ]);
    expect(prompt).toContain('[Roundtable] Should we migrate to SQLite WAL?');
    expect(prompt).toContain('Architect (systems), Critic (reliability)');
  });

  it('builds a dynamic multi-perspective prompt without hardcoded roles in direct chat', () => {
    const prompt = buildRoundtablePrompt('Evaluate remote vs hybrid policy');
    expect(prompt).toContain('[Roundtable] Evaluate remote vs hybrid policy');
    expect(prompt).toContain('3 distinct, complementary perspectives');
  });
});
