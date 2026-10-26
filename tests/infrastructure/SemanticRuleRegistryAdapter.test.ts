import {
  RuleBasedExtractorAdapter,
  SemanticRuleRegistryAdapter,
} from '../../src/shared/infrastructure/memory/SemanticRuleRegistryAdapter.js';

const USES_RULE = {
  relation: 'uses' as const,
  triggers: ['uses'],
  subjectCategory: 'technology' as const,
  objectCategory: 'technology' as const,
};

describe('SemanticRuleRegistryAdapter', () => {
  it('starts empty and stores registered rules', () => {
    const registry = new SemanticRuleRegistryAdapter();
    expect(registry.getRules()).toEqual([]);
    registry.registerRule(USES_RULE);
    expect(registry.getRules()).toEqual([USES_RULE]);
  });

  it('registers rule batches and returns copies', () => {
    const registry = new SemanticRuleRegistryAdapter([USES_RULE]);
    const snapshot = registry.getRules();
    expect(snapshot.length).toBe(1);
    snapshot.push(USES_RULE);
    expect(registry.getRules().length).toBe(1);
  });
});

describe('RuleBasedExtractorAdapter', () => {
  it('extracts facts on word boundaries', () => {
    const extractor = new RuleBasedExtractorAdapter(new SemanticRuleRegistryAdapter([USES_RULE]));
    const facts = extractor.extractFacts('Zavorth uses SQLite store.');
    expect(facts.length).toBe(1);
    expect(facts[0]).toMatchObject({ subject: 'Zavorth', relation: 'uses', object: 'SQLite store' });
  });

  it('ignores partial-word triggers and blank lines', () => {
    const extractor = new RuleBasedExtractorAdapter(new SemanticRuleRegistryAdapter([USES_RULE]));
    expect(extractor.extractFacts('Contiguous muscles.')).toEqual([]);
    expect(extractor.extractFacts('   \n  ')).toEqual([]);
  });
});
