import { normalizeSkillName } from '../../../../src/domain/ecosystem/skills/SkillNameNormalizer.js';

describe('SkillNameNormalizer', () => {
  it('derives slugs from human-declared names', () => {
    expect(normalizeSkillName('Code Review')).toBe('code-review');
    expect(normalizeSkillName('Guided Plan Review')).toBe('guided-plan-review');
    expect(normalizeSkillName('API & SDK Tools')).toBe('api-sdk-tools');
  });

  it('folds accents and unicode marks to base letters', () => {
    expect(normalizeSkillName('Análise de Dados')).toBe('analise-de-dados');
    expect(normalizeSkillName('  Café  Operações  ')).toBe('cafe-operacoes');
  });

  it('treats underscores and separator runs as single hyphens', () => {
    expect(normalizeSkillName('my_skill')).toBe('my-skill');
    expect(normalizeSkillName('Code    Review')).toBe('code-review');
  });

  it('drops punctuation, symbols, and emoji without leaving gaps', () => {
    expect(normalizeSkillName('Review 🚀 Council!')).toBe('review-council');
    expect(normalizeSkillName('(beta) Skill')).toBe('beta-skill');
  });

  it('keeps digits and mixed alphanumeric names stable', () => {
    expect(normalizeSkillName('GPT 5 Reviewer')).toBe('gpt-5-reviewer');
    expect(normalizeSkillName('v2-migration-notes')).toBe('v2-migration-notes');
  });

  it('is idempotent for names that are already slugs', () => {
    expect(normalizeSkillName('code-review')).toBe('code-review');
    expect(normalizeSkillName(normalizeSkillName('Zavorth Ops Runtime'))).toBe('zavorth-ops-runtime');
  });

  it('returns an empty string when nothing usable remains', () => {
    expect(normalizeSkillName('***')).toBe('');
    expect(normalizeSkillName('   ')).toBe('');
    expect(normalizeSkillName('')).toBe('');
  });

  it('handles missing input without throwing', () => {
    expect(normalizeSkillName(undefined as unknown as string)).toBe('');
    expect(normalizeSkillName(null as unknown as string)).toBe('');
  });
});
