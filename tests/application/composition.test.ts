import {
  createAutonomyPorts,
  createCapabilityPorts,
  createMemoryPorts,
  createSkillPorts,
} from '../../src/bootstrap/composition/container.js';
import { loadPolicies } from '../../src/bootstrap/composition/policies.js';

const RULE = {
  relation: 'uses' as const,
  triggers: ['uses'],
  subjectCategory: 'technology' as const,
  objectCategory: 'technology' as const,
};

describe('policies', () => {
  it('loads safe defaults and honors valid overrides', () => {
    expect(loadPolicies().sandbox.timeoutMs).toBe(5000);
    expect(loadPolicies({ ZAVORTH_SANDBOX_TIMEOUT_MS: '250' }).sandbox.timeoutMs).toBe(250);
    expect(loadPolicies({ ZAVORTH_SANDBOX_TIMEOUT_MS: 'nope' }).sandbox.timeoutMs).toBe(5000);
  });
});

describe('container', () => {
  it('builds fresh memory and autonomy graphs per call', async () => {
    const first = createMemoryPorts({ semanticRules: [RULE] });
    const second = createMemoryPorts({ semanticRules: [RULE] });
    expect(first.registry).not.toBe(second.registry);
    const result = await first.useCase.consolidate('Zavorth uses SQLite.');
    expect(result.events).toEqual([{ type: 'facts-pending', count: 1, reason: 'No fact store was injected.' }]);
    expect(createAutonomyPorts().sandbox.isAllowed('npx jest x', loadPolicies().sandbox)).toBe(true);
  });

  it('refuses skill composition without an explicit test runner', () => {
    expect(() => createSkillPorts()).toThrow('explicit SkillTestRunnerPort');
  });

  it('wires aliases and manifests without hardcoded families', () => {
    const { useCase } = createCapabilityPorts({
      capabilityAliases: { google: 'gemini' },
      capabilityManifests: [{ adapterName: 'Gemini', providerFamilies: ['gemini'] }],
    });
    expect(useCase.resolve('google').manifestName).toBe('Gemini');
  });
});
