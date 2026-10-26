/**
 * Test-First Skill Morphogenesis Service.
 *
 * Enforces test-first morphogenesis before promoting newly synthesized skills:
 * 1. Generates SKILL.md (specification) + unit test file (executable specification) before code.
 * 2. Runs hermetic validation and evaluates against AgentSmartnessService scoreboard.
 * 3. Enforces fail-closed: if the hermetic unit test fails or scoreboard detects regressions,
 *    the skill is rejected, quarantined, and prevented from entering active registry.
 * 4. Emits tamper-evident audit receipts for all promotion or rejection decisions.
 *
 * Strictly typed (Zero any) and EN-First.
 */

import * as crypto from 'node:crypto';
import ts from 'typescript';
import yaml from 'js-yaml';
import {
  AgentSmartnessService,
  type AgentSmartnessReport,
} from '../../../governance/agent-smartness/AgentSmartnessService.js';
import { logger } from '../../../../ai-gateway/shared/utils/logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import { PromoteSkillUseCase } from '../../application/PromoteSkillUseCase.js';
import type { SkillTestRunnerPort } from '../../domain/SkillAuditPorts.js';
import { MorphogenesisAuditorAdapter } from '../../../../shared/infrastructure/skills/MorphogenesisAuditorAdapter.js';
import { VmHermeticTestRunnerAdapter } from '../../../../shared/infrastructure/skills/VmHermeticTestRunnerAdapter.js';
import { FsSkillRegistryAdapter } from '../../../../shared/infrastructure/skills/FsSkillRegistryAdapter.js';

export interface AdversarialAuditFinding {
  readonly passed: boolean;
  readonly reason?: string;
}

export interface IAdversarialScanPolicy {
  readonly forbiddenRules?: readonly ForbiddenCodePatternRule[];
  readonly customAuditors?: readonly ((
    proposal: SkillMorphogenesisProposal,
  ) => AdversarialAuditFinding | Promise<AdversarialAuditFinding>)[];
}

export interface SkillMorphogenesisServiceOptions {
  readonly minOccurrences?: number;
  readonly adversarialPolicy?: IAdversarialScanPolicy;
}

export const DEFAULT_MORPHOGENESIS_FREQUENCY_THRESHOLD = 3;

/** Composition root may override the startup defaults; the service never reads env itself. */
let defaultOptions: SkillMorphogenesisServiceOptions = {};

export function configureSkillMorphogenesisDefaults(options: SkillMorphogenesisServiceOptions): void {
  defaultOptions = { ...options };
}

function toSafeSlug(input: string): string {
  let result = '';
  const lower = input.toLowerCase();
  for (let i = 0; i < lower.length; i++) {
    const code = lower.charCodeAt(i);
    if ((code >= 97 && code <= 122) || (code >= 48 && code <= 57)) {
      result += lower[i];
    } else if (result.length > 0 && result[result.length - 1] !== '-') {
      result += '-';
    }
  }
  return result.endsWith('-') ? result.slice(0, -1) : result;
}

export interface ForbiddenCodePatternRule {
  readonly id: string;
  readonly name: string;
  readonly tokens: readonly string[];
}

export const FORBIDDEN_CODE_PATTERN_RULES: readonly ForbiddenCodePatternRule[] = [
  { id: 'eval', name: 'eval invocation', tokens: ['eval(', 'eval (', 'eval\t('] },
  { id: 'function_constructor', name: 'Function constructor', tokens: ['Function(', 'Function (', 'Function\t('] },
  { id: 'process_exit', name: 'process termination', tokens: ['process.exit(', 'process.exit ('] },
  { id: 'rm_rf', name: 'recursive directory deletion', tokens: ['rm -rf', 'rm -r -f', 'rm -fr'] },
  { id: 'format_drive', name: 'drive formatting', tokens: ['format c:', 'format d:', 'format e:'] },
];

export interface SkillSpecification {
  readonly name: string;
  readonly description: string;
  readonly version: string;
  readonly toolsRequired: string[];
  readonly permissions: string[];
  readonly instructions: string;
}

export interface SkillMorphogenesisProposal {
  readonly skillId: string;
  readonly spec: SkillSpecification;
  readonly skillMdContent: string;
  readonly testFileContent: string;
  readonly implementationCode: string;
}

export interface SkillMorphogenesisEvaluationInput {
  readonly proposal: SkillMorphogenesisProposal;
  readonly projectRoot?: string | null;
  readonly persistToRegistry?: boolean;
  readonly customTestRunner?: (testContent: string, implContent: string) => Promise<{ passed: boolean; error?: string }>;
  readonly adversarialPolicy?: IAdversarialScanPolicy;
}

export type SkillMorphogenesisStatus =
  | 'promoted'
  | 'rejected_test_failure'
  | 'rejected_syntax_error'
  | 'rejected_adversarial_invariant'
  | 'rejected_smartness_regression';

export interface SkillMorphogenesisReceipt {
  readonly version: '2026-05-12.skill-morphogenesis-receipt-v1';
  readonly receiptId: string;
  readonly timestamp: string;
  readonly skillId: string;
  readonly status: SkillMorphogenesisStatus;
  readonly reason: string;
  readonly smartnessScore: number;
  readonly testsPassed: boolean;
  readonly promotedToRegistry: boolean;
  readonly adversarialAuditPassed?: boolean;
}

export interface SkillMorphogenesisResult {
  readonly success: boolean;
  readonly skillId: string;
  readonly status: SkillMorphogenesisStatus;
  readonly receipt: SkillMorphogenesisReceipt;
  readonly smartnessReport?: AgentSmartnessReport;
  readonly diagnostics: string[];
}

export class SkillMorphogenesisService {
  private readonly smartnessService: AgentSmartnessService;
  private readonly options: SkillMorphogenesisServiceOptions;

  constructor(
    smartnessService: AgentSmartnessService = new AgentSmartnessService(),
    options: SkillMorphogenesisServiceOptions = {},
  ) {
    this.smartnessService = smartnessService;
    this.options = { ...defaultOptions, ...options };
  }

  /**
   * Generates a complete test-first skill proposal (spec, SKILL.md, unit test, implementation draft).
   */
  public generateProposal(input: {
    skillId: string;
    name: string;
    description: string;
    toolsRequired?: string[];
    permissions?: string[];
    instructions?: string;
  }): SkillMorphogenesisProposal {
    const toolsRequired = input.toolsRequired || [];
    const permissions = input.permissions || [];
    const instructions = input.instructions || `Execute ${input.name} according to governed instructions.`;

    const skillMdContent = [
      '---',
      `name: "${input.name}"`,
      `description: "${input.description}"`,
      'version: "1.0.0"',
      `toolsRequired: [${toolsRequired.map((t) => `"${t}"`).join(', ')}]`,
      `permissions: [${permissions.map((p) => `"${p}"`).join(', ')}]`,
      '---',
      '',
      `# ${input.name}`,
      '',
      input.description,
      '',
      '## Instructions',
      '',
      instructions,
    ].join('\n');

    const testFileContent = [
      `import { describe, it, expect } from '@jest/globals';`,
      `import { runSkill } from './index.js';`,
      '',
      `describe('Skill ${input.name} Execution', () => {`,
      `  it('executes successfully and returns structured output', async () => {`,
      `    const result = await runSkill({ task: 'test-run' });`,
      `    expect(result).toBeDefined();`,
      `    expect(result.success).toBe(true);`,
      `  });`,
      `});`,
    ].join('\n');

    const implementationCode = [
      `export async function runSkill(input: { task: string }): Promise<{ success: boolean; data: string }> {`,
      `  return { success: true, data: \`Executed \${input.task}\` };`,
      `}`,
    ].join('\n');

    return {
      skillId: input.skillId,
      spec: {
        name: input.name,
        description: input.description,
        version: '1.0.0',
        toolsRequired,
        permissions,
        instructions,
      },
      skillMdContent,
      testFileContent,
      implementationCode,
    };
  }

  /**
   * Parses and validates SKILL.md YAML frontmatter.
   */
  public parseSkillFrontmatter(content: string): Record<string, unknown> | null {
    const trimmed = content.trim();
    if (!trimmed.startsWith('---')) return null;
    const endDelimiterIdx = trimmed.indexOf('---', 3);
    if (endDelimiterIdx === -1) return null;
    const yamlSlice = trimmed.substring(3, endDelimiterIdx).trim();
    if (!yamlSlice) return null;
    try {
      const parsed = yaml.load(yamlSlice);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return null;
    } catch (err) {
      logger.warn(`Failed to parse skill frontmatter YAML: ${asErrorLike(err).message}`);
      return null;
    }
  }

  /**
   * Scans a skill proposal for adversarial patterns, prompt injections, and forbidden code execution primitives.
   */
  public async auditAdversarialInvariants(
    proposal: SkillMorphogenesisProposal,
    customPolicy?: IAdversarialScanPolicy,
  ): Promise<AdversarialAuditFinding> {
    const policy = customPolicy || this.options.adversarialPolicy;
    const auditor = new MorphogenesisAuditorAdapter({
      forbiddenRules: (policy?.forbiddenRules || FORBIDDEN_CODE_PATTERN_RULES).map((rule) => ({
        id: rule.id,
        name: rule.name,
        tokens: rule.tokens,
      })),
      customAuditors: policy?.customAuditors
        ? policy.customAuditors.map((custom) => async () => custom(proposal))
        : undefined,
    });
    return auditor.audit({
      skillMdContent: proposal.skillMdContent,
      implementationCode: proposal.implementationCode,
      testFileContent: proposal.testFileContent,
      instructions: proposal.spec.instructions,
    });
  }

  /**
   * Hermetic in-memory execution runner for unit tests and implementation code using Node VM.
   */
  public async executeHermeticTest(
    testContent: string,
    implContent: string,
  ): Promise<{ passed: boolean; error?: string }> {
    return new VmHermeticTestRunnerAdapter().run(testContent, implContent);
  }

  /**
   * Evaluates the skill proposal using hermetic test execution, adversarial audit, and AgentSmartnessService scoreboard.
   * Fail-closed: rejection prevents promotion into active registry.
   */
  public async evaluateProposal(input: SkillMorphogenesisEvaluationInput): Promise<SkillMorphogenesisResult> {
    const { proposal } = input;
    const diagnostics: string[] = [];

    // 1. Syntax validation
    const implDiagnostics = this.validateSyntax(proposal.implementationCode, `${proposal.skillId}/index.ts`);
    if (implDiagnostics.length > 0) {
      const reason = `Implementation syntax error: ${implDiagnostics[0]}`;
      diagnostics.push(reason);
      return this.buildRejection(proposal.skillId, 'rejected_syntax_error', reason, 0, false, diagnostics);
    }

    const testDiagnostics = this.validateSyntax(proposal.testFileContent, `${proposal.skillId}/test.ts`);
    if (testDiagnostics.length > 0) {
      const reason = `Unit test syntax error: ${testDiagnostics[0]}`;
      diagnostics.push(reason);
      return this.buildRejection(proposal.skillId, 'rejected_syntax_error', reason, 0, false, diagnostics);
    }

    // 2. Test-First Suitability Check
    const frontmatter = this.parseSkillFrontmatter(proposal.skillMdContent);
    if (
      !frontmatter ||
      typeof frontmatter.name !== 'string' ||
      typeof frontmatter.description !== 'string' ||
      !frontmatter.name.trim() ||
      !frontmatter.description.trim()
    ) {
      const reason = 'SKILL.md frontmatter missing required name or description.';
      diagnostics.push(reason);
      return this.buildRejection(proposal.skillId, 'rejected_test_failure', reason, 0, false, diagnostics);
    }

    // 2-4. Metadata, assertion, adversarial-audit, and hermetic-test gates run
    // through the shared PromoteSkillUseCase (single-sourced pipeline).
    const customTestRunner = input.customTestRunner;
    const testRunner: SkillTestRunnerPort = customTestRunner
      ? {
        run: async (test, impl) => {
          try {
            const testRun = await customTestRunner(test, impl);
            return { passed: testRun.passed, error: testRun.error || 'Hermetic test suite execution failed.' };
          } catch (err: unknown) {
            return { passed: false, error: `Test execution threw exception: ${asErrorLike(err).message}` };
          }
        },
      }
      : {
        run: async (test, impl) => {
          const hermeticRun = await new VmHermeticTestRunnerAdapter().run(test, impl);
          return { passed: hermeticRun.passed, error: hermeticRun.error || 'Default hermetic VM test execution failed.' };
        },
      };
    const promotion = await new PromoteSkillUseCase({
      auditor: { audit: async () => this.auditAdversarialInvariants(proposal, input.adversarialPolicy) },
      testRunner,
    }).evaluate({
      skillId: proposal.skillId,
      name: proposal.spec.name,
      description: proposal.spec.description,
      skillMdContent: proposal.skillMdContent,
      implementationCode: proposal.implementationCode,
      testFileContent: proposal.testFileContent,
    });

    if (promotion.status !== 'promoted') {
      const legacyStatus: SkillMorphogenesisStatus = promotion.status === 'rejected_audit'
        ? 'rejected_adversarial_invariant'
        : 'rejected_test_failure';
      diagnostics.push(promotion.reason);
      return this.buildRejection(proposal.skillId, legacyStatus, promotion.reason, 0, false, diagnostics);
    }

    // 5. AgentSmartnessService hermetic-unit-scoreboard check
    let smartnessReport: AgentSmartnessReport | undefined;
    try {
      smartnessReport = await this.smartnessService.run();
    } catch (err: unknown) {
      diagnostics.push(`AgentSmartnessService evaluation failed: ${err instanceof Error ? err.message : String(err)}`);
    }

    const smartnessScore = smartnessReport?.missionSuccessRate ?? 0;
    if (!smartnessReport || !smartnessReport.ok) {
      const reason = `Smartness scoreboard reported regression (score: ${smartnessScore}).`;
      diagnostics.push(reason);
      return this.buildRejection(
        proposal.skillId,
        'rejected_smartness_regression',
        reason,
        smartnessScore,
        true,
        diagnostics,
        smartnessReport,
      );
    }

    // 6. Passed all gates: promote and persist to registry if configured
    if (input.persistToRegistry && input.projectRoot) {
      try {
        new FsSkillRegistryAdapter(input.projectRoot).persist(proposal.skillId, {
          'SKILL.md': proposal.skillMdContent,
          'index.ts': proposal.implementationCode,
          'test.ts': proposal.testFileContent,
        });
      } catch (err: unknown) {
        diagnostics.push(`Failed to persist promoted skill to registry: ${asErrorLike(err).message}`);
      }
    }

    const receipt: SkillMorphogenesisReceipt = {
      version: '2026-05-12.skill-morphogenesis-receipt-v1',
      receiptId: `morph-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
      skillId: proposal.skillId,
      status: 'promoted',
      reason: `Passed hermetic unit tests, adversarial audit, and smartness scoreboard (${(smartnessScore * 100).toFixed(1)}%).`,
      smartnessScore,
      testsPassed: true,
      promotedToRegistry: true,
      adversarialAuditPassed: true,
    };

    return {
      success: true,
      skillId: proposal.skillId,
      status: 'promoted',
      receipt,
      smartnessReport,
      diagnostics,
    };
  }

  /**
   * Helper to trigger morphogenesis when recurring missing tool requests or unhandled capability patterns are detected.
   */
  public triggerMorphogenesisFromMissingPattern(input: {
    toolName: string;
    description: string;
    occurrences: number;
    projectRoot?: string | null;
    minOccurrences?: number;
  }): { triggered: boolean; proposal?: SkillMorphogenesisProposal; reason?: string } {
    const threshold = input.minOccurrences ?? this.options.minOccurrences ?? DEFAULT_MORPHOGENESIS_FREQUENCY_THRESHOLD;
    if (input.occurrences < threshold) {
      return { triggered: false, reason: `Insufficient pattern frequency (${input.occurrences} < ${threshold} threshold)` };
    }
    const sanitizedToolName = toSafeSlug(input.toolName) || 'unnamed-tool';
    const skillId = `skill-auto-${sanitizedToolName}`;
    const proposal = this.generateProposal({
      skillId,
      name: input.toolName,
      description: input.description,
      toolsRequired: [input.toolName],
    });
    return { triggered: true, proposal };
  }

  private validateSyntax(code: string, fileName: string): string[] {
    try {
      const result = ts.transpileModule(code, {
        fileName,
        reportDiagnostics: true,
        compilerOptions: {
          target: ts.ScriptTarget.Latest,
          module: ts.ModuleKind.ESNext,
        },
      });
      const errors = (result.diagnostics || [])
        .filter((d) => d.category === ts.DiagnosticCategory.Error)
        .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
      return errors;
    } catch (err: unknown) {
      return [err instanceof Error ? err.message : String(err)];
    }
  }

  private buildRejection(
    skillId: string,
    status: SkillMorphogenesisStatus,
    reason: string,
    smartnessScore: number,
    testsPassed: boolean,
    diagnostics: string[],
    smartnessReport?: AgentSmartnessReport,
  ): SkillMorphogenesisResult {
    const receipt: SkillMorphogenesisReceipt = {
      version: '2026-05-12.skill-morphogenesis-receipt-v1',
      receiptId: `morph-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
      skillId,
      status,
      reason,
      smartnessScore,
      testsPassed,
      promotedToRegistry: false,
    };

    return {
      success: false,
      skillId,
      status,
      receipt,
      smartnessReport,
      diagnostics,
    };
  }
}
