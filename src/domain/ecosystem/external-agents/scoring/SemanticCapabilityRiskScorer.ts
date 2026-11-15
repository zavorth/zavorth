import type { CapabilityFabricRiskLevel } from '../../../../contracts/capability/UniversalCapabilityFabricContract.js';

export type RiskScoringContext = {
  readonly name: string;
  readonly description?: string;
  readonly kind?: 'tool' | 'resource' | 'prompt' | 'action';
  readonly requiresApproval?: boolean;
  readonly isReadOnly?: boolean;
  readonly isDestructive?: boolean;
  readonly inputSchema?: Readonly<Record<string, unknown>>;
  readonly customPolicyRules?: {
    readonly highRiskNames?: readonly string[];
    readonly lowRiskNames?: readonly string[];
  };
};

export interface CapabilityRiskScorerPort {
  computeRisk(context: RiskScoringContext): CapabilityFabricRiskLevel;
  isExecutable(context: RiskScoringContext): boolean;
}

const DESTRUCTIVE_WORD_BOUNDARY = /\b(delete|drop|destroy|purge|truncate|terminate|exec|execute|spawn|eval|format|kill|unlink)\b/i;
const MUTATION_WORD_BOUNDARY = /\b(write|update|modify|create|insert|post|patch|publish|send|set)\b/i;
const EXECUTABLE_WORD_BOUNDARY = /\b(exec|execute|spawn|shell|bash|sh|terminal|cli|process|eval|run_command)\b/i;

export class SemanticCapabilityRiskScorer implements CapabilityRiskScorerPort {
  public computeRisk(context: RiskScoringContext): CapabilityFabricRiskLevel {
    if (context.requiresApproval || context.isDestructive) return 'high';
    if (context.isReadOnly || context.kind === 'resource' || context.kind === 'prompt') return 'low';

    const policyRisk = this.checkCustomPolicyRules(context);
    if (policyRisk) return policyRisk;

    const schemaRisk = this.checkSchemaSemantics(context.inputSchema);
    if (schemaRisk) return schemaRisk;

    return this.evaluateWordBoundaries(`${context.name} ${context.description || ''}`);
  }

  public isExecutable(context: RiskScoringContext): boolean {
    if (context.requiresApproval) return true;
    if (context.kind === 'resource' || context.kind === 'prompt') return false;

    if (this.hasExecutableSchemaParams(context.inputSchema)) return true;
    return EXECUTABLE_WORD_BOUNDARY.test(context.name);
  }

  private checkCustomPolicyRules(context: RiskScoringContext): CapabilityFabricRiskLevel | null {
    const rules = context.customPolicyRules;
    if (!rules) return null;

    if (rules.highRiskNames?.includes(context.name)) return 'high';
    if (rules.lowRiskNames?.includes(context.name)) return 'low';
    return null;
  }

  private checkSchemaSemantics(schema?: Readonly<Record<string, unknown>>): CapabilityFabricRiskLevel | null {
    if (!schema) return null;
    if (schema.readOnly === true || schema.mutation === false) return 'low';
    if (schema.destructive === true || this.hasExecutableSchemaParams(schema)) return 'high';
    return null;
  }

  private hasExecutableSchemaParams(schema?: Readonly<Record<string, unknown>>): boolean {
    if (!schema || typeof schema.properties !== 'object' || schema.properties === null) return false;
    const props = Object.keys(schema.properties as Record<string, unknown>).map((k) => k.toLowerCase());
    return props.some((p) => p === 'command' || p === 'cmd' || p === 'script' || p === 'shell' || p === 'code');
  }

  private evaluateWordBoundaries(text: string): CapabilityFabricRiskLevel {
    if (DESTRUCTIVE_WORD_BOUNDARY.test(text)) return 'high';
    if (MUTATION_WORD_BOUNDARY.test(text)) return 'medium';
    return 'low';
  }
}
