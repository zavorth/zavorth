import type {
  SemanticFactExtractorPort,
  SemanticFact,
  SemanticRelationRule,
  SemanticRuleRegistryPort,
} from '../../../domain/memory/domain/SemanticFactPorts.js';

function isBoundaryChar(char: string | undefined): boolean {
  if (!char) return true;
  return (
    char === ' ' ||
    char === '\t' ||
    char === '\n' ||
    char === '\r' ||
    char === '.' ||
    char === ',' ||
    char === ';' ||
    char === ':' ||
    char === '!' ||
    char === '?' ||
    char === '-' ||
    char === '(' ||
    char === ')' ||
    char === '[' ||
    char === ']'
  );
}

function trimTrailingPunctuation(value: string): string {
  let end = value.length;
  while (end > 0) {
    const char = value[end - 1];
    if (char === '.' || char === ';' || char === ',' || char === '!' || char === '?' || char === ' ') {
      end--;
    } else {
      break;
    }
  }
  return value.substring(0, end);
}

/** Exported so callers own their rule defaults instead of a hidden global. */
export function matchSemanticFactLine(
  line: string,
  rules: readonly SemanticRelationRule[],
): SemanticFact | null {
  return matchLine(line, rules);
}

/** In-memory rule store behind the domain registry port. Consumers supply initial rules. */
export class SemanticRuleRegistryAdapter implements SemanticRuleRegistryPort {
  private readonly rules: SemanticRelationRule[] = [];

  constructor(initialRules: readonly SemanticRelationRule[] = []) {
    this.registerRules(initialRules);
  }

  public registerRule(rule: SemanticRelationRule): void {
    this.rules.push(rule);
  }

  public registerRules(rules: readonly SemanticRelationRule[]): void {
    for (const rule of rules) {
      this.registerRule(rule);
    }
  }

  public getRules(): readonly SemanticRelationRule[] {
    return [...this.rules];
  }
}

/** Offline rule-based extractor behind the domain extractor port. No model calls. */
export class RuleBasedExtractorAdapter implements SemanticFactExtractorPort {
  private readonly registry: SemanticRuleRegistryPort;

  constructor(registry: SemanticRuleRegistryPort) {
    this.registry = registry;
  }

  public extractFacts(text: string): readonly SemanticFact[] {
    const results: SemanticFact[] = [];
    const rules = this.registry.getRules();
    for (const line of text.split('\n')) {
      const fact = matchLine(line, rules);
      if (fact) {
        results.push(fact);
      }
    }
    return results;
  }
}

function matchLine(line: string, rules: readonly SemanticRelationRule[]): SemanticFact | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  for (const rule of rules) {
    for (const trigger of rule.triggers) {
      const index = lower.indexOf(trigger);
      if (index === -1) continue;
      const before = index > 0 ? lower[index - 1] : undefined;
      const after = index + trigger.length < lower.length ? lower[index + trigger.length] : undefined;
      if (!isBoundaryChar(before) || !isBoundaryChar(after)) continue;
      const rawSubject = trimmed.substring(0, index).trim();
      const rawObject = trimTrailingPunctuation(trimmed.substring(index + trigger.length).trim());
      const subject = rule.defaultSubject || rawSubject;
      if (subject && rawObject) {
        return {
          subject,
          subjectCategory: rule.subjectCategory,
          relation: rule.relation,
          object: rawObject,
          objectCategory: rule.objectCategory,
        };
      }
    }
  }
  return null;
}
