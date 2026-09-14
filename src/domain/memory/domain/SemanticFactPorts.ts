export type SemanticFactCategory =
  | 'decision'
  | 'architecture'
  | 'preference'
  | 'technology'
  | 'rule';

export type SemanticFactRelation =
  | 'invalidates'
  | 'precedes'
  | 'derived_from'
  | 'prefers'
  | 'uses';

export type SemanticFact = {
  subject: string;
  subjectCategory: SemanticFactCategory;
  relation: SemanticFactRelation;
  object: string;
  objectCategory: SemanticFactCategory;
  description?: string;
  weight?: number;
};

export type SemanticRelationRule = {
  relation: SemanticFactRelation;
  triggers: readonly string[];
  subjectCategory: SemanticFactCategory;
  objectCategory: SemanticFactCategory;
  defaultSubject?: string;
};

/** Source-agnostic fact extraction contract. Implementations may use local rules or a governed model engine. */
export type SemanticFactExtractorPort = {
  extractFacts(text: string): Promise<readonly SemanticFact[]> | readonly SemanticFact[];
};

/** Runtime-extensible rule set contract. No hardcoded rule assumptions in consumers. */
export type SemanticRuleRegistryPort = {
  registerRule(rule: SemanticRelationRule): void;
  registerRules(rules: readonly SemanticRelationRule[]): void;
  getRules(): readonly SemanticRelationRule[];
};
