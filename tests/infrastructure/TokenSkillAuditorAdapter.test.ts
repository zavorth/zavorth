import {
  InMemorySkillRegistryAdapter,
  TokenSkillAuditorAdapter,
} from '../../src/shared/infrastructure/skills/TokenSkillAuditorAdapter.js';

const EVAL_RULE = { id: 'eval', name: 'eval invocation', tokens: ['eval('] as readonly string[] };

function proposal(overrides = {}) {
  return {
    skillMdContent: 'safe skill',
    implementationCode: 'export function run(): boolean { return true; }',
    testFileContent: 'it works',
    ...overrides,
  };
}

describe('TokenSkillAuditorAdapter', () => {
  it('flags injected forbidden tokens case-insensitively', () => {
    const auditor = new TokenSkillAuditorAdapter([EVAL_RULE]);
    const result = auditor.audit(proposal({ implementationCode: 'EVAL(unsafe)' }));
    expect(result.passed).toBe(false);
    expect(result.reason?.includes('eval invocation')).toBe(true);
  });

  it('passes clean proposals and empty rule sets', () => {
    expect(new TokenSkillAuditorAdapter([EVAL_RULE]).audit(proposal()).passed).toBe(true);
    expect(new TokenSkillAuditorAdapter().audit(proposal()).passed).toBe(true);
  });
});

describe('InMemorySkillRegistryAdapter', () => {
  it('round-trips persisted skill files', () => {
    const registry = new InMemorySkillRegistryAdapter();
    registry.persist('demo', { 'SKILL.md': 'name: demo' });
    expect(registry.read('demo')).toEqual({ 'SKILL.md': 'name: demo' });
    expect(registry.read('missing')).toBeUndefined();
  });
});
