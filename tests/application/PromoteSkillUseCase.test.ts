import { PromoteSkillUseCase } from '../../src/domain/ecosystem/application/PromoteSkillUseCase.js';
import {
  InMemorySkillRegistryAdapter,
  TokenSkillAuditorAdapter,
} from '../../src/shared/infrastructure/skills/TokenSkillAuditorAdapter.js';

function proposal(overrides = {}) {
  return {
    skillId: 'demo',
    name: 'Demo',
    description: 'Demonstration skill',
    skillMdContent: 'name: Demo',
    implementationCode: 'export function run(): boolean { return true; }',
    testFileContent: 'expect(run()).toBe(true)',
    ...overrides,
  };
}

function setup(runPassed = true) {
  const registry = new InMemorySkillRegistryAdapter();
  const useCase = new PromoteSkillUseCase({
    auditor: new TokenSkillAuditorAdapter([{ id: 'eval', name: 'eval', tokens: ['eval('] }]),
    testRunner: { run: async () => (runPassed ? { passed: true } : { passed: false, error: 'red' }) },
    registry,
  });
  return { useCase, registry };
}

describe('PromoteSkillUseCase', () => {
  it('promotes clean proposals and persists files', async () => {
    const { useCase, registry } = setup();
    const result = await useCase.evaluate(proposal());
    expect(result.status).toBe('promoted');
    expect(result.promoted).toBe(true);
    expect(registry.read('demo')).toMatchObject({ 'SKILL.md': 'name: Demo' });
  });

  it('rejects missing metadata before auditing', async () => {
    const { useCase } = setup();
    const result = await useCase.evaluate(proposal({ name: '  ' }));
    expect(result.status).toBe('rejected_metadata');
  });

  it('rejects assertion-free tests', async () => {
    const { useCase } = setup();
    const result = await useCase.evaluate(proposal({ testFileContent: 'no checks here' }));
    expect(result.status).toBe('rejected_test');
  });

  it('rejects adversarial code and failing tests', async () => {
    const { useCase } = setup();
    expect((await useCase.evaluate(proposal({ implementationCode: 'eval(x)' }))).status).toBe('rejected_audit');
    const failing = setup(false);
    expect((await failing.useCase.evaluate(proposal())).status).toBe('rejected_test');
  });
});
