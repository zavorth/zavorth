import {
  formatSkillFrontmatterIssues,
  skillFrontmatterSchema,
} from '../../../../src/domain/ecosystem/skills/SkillFrontmatterSchema.js';

function parse(frontmatter: Record<string, unknown>) {
  return skillFrontmatterSchema.safeParse(frontmatter);
}

describe('skillFrontmatterSchema', () => {
  it('normalizes declared names and preserves the display name', () => {
    const result = parse({ name: 'Code Review', description: 'Review implementation changes for correctness.' });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.name).toBe('code-review');
    expect(result.data.displayName).toBe('Code Review');
  });

  it('accepts a slug name as-is and uses it as the display name', () => {
    const result = parse({ name: 'code-review', description: 'Review implementation changes for correctness.' });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.name).toBe('code-review');
    expect(result.data.displayName).toBe('code-review');
  });

  it('lets an explicit display name win over the declared name', () => {
    const result = parse({
      name: 'code-review',
      displayName: 'Deep Code Review',
      description: 'Review implementation changes for correctness.',
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.displayName).toBe('Deep Code Review');
  });

  it('normalizes aliases to unique slugs', () => {
    const result = parse({
      name: 'Review Council',
      description: 'Multi-reviewer governed review of implementation changes.',
      aliases: ['Deep_Review', 'council review', 'review-council'],
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.aliases).toEqual(['deep-review', 'council-review', 'review-council']);
  });

  it('rejects duplicate aliases after normalization', () => {
    const result = parse({
      name: 'Review Council',
      description: 'Multi-reviewer governed review of implementation changes.',
      aliases: ['review council', 'review-council'],
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(formatSkillFrontmatterIssues(result.error.issues)).toContain('aliases');
  });

  it('rejects a name that normalizes to nothing with an explicit reason', () => {
    const result = parse({ name: '***', description: 'Review implementation changes for correctness.' });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(formatSkillFrontmatterIssues(result.error.issues)).toContain('name');
  });

  it('rejects declared names outside the length bounds', () => {
    const short = parse({ name: 'ab', description: 'Review implementation changes for correctness.' });
    const long = parse({ name: 'a'.repeat(65), description: 'Review implementation changes for correctness.' });

    expect(short.success).toBe(false);
    expect(long.success).toBe(false);
  });

  it('rejects descriptions outside the length bounds', () => {
    const short = parse({ name: 'Code Review', description: 'too short' });
    const long = parse({ name: 'Code Review', description: 'x'.repeat(501) });

    expect(short.success).toBe(false);
    expect(long.success).toBe(false);
  });

  it('passes unknown metadata through untouched', () => {
    const result = parse({
      name: 'Code Review',
      description: 'Review implementation changes for correctness.',
      license: 'Zavorth-Internal',
      requiredApproval: 'tool-preview',
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.license).toBe('Zavorth-Internal');
    expect(result.data.requiredApproval).toBe('tool-preview');
  });
});
