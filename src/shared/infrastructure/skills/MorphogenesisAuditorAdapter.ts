import ts from 'typescript';
import type { SkillAuditResult, SkillAuditorPort } from '../../../domain/ecosystem/domain/SkillAuditPorts.js';
import { detectSecretKinds } from '../../../domain/security/SecretRedactionService.js';
import { detectPromptInjectionIndicators } from '../../../domain/security/UntrustedContent.js';
import { TokenSkillAuditorAdapter, type TokenAuditRule } from './TokenSkillAuditorAdapter.js';

/** Parses TypeScript AST to catch dynamic eval, Function constructor, dynamic import(), and dynamic require(). */
export function auditTypeScriptAst(code: string): SkillAuditResult {
  if (!code.trim()) return { passed: true };
  const sourceFile = ts.createSourceFile('skill.ts', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let violation: string | null = null;

  const visit = (node: ts.Node): void => {
    if (violation) return;

    if (ts.isCallExpression(node)) {
      if (ts.isIdentifier(node.expression) && node.expression.text === 'eval') {
        violation = 'AST violation: direct eval() call is forbidden in generated skills';
        return;
      }
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        const firstArg = node.arguments[0];
        if (!firstArg || !ts.isStringLiteralLike(firstArg)) {
          violation = 'AST violation: dynamic import() with non-literal specifier is forbidden';
          return;
        }
      }
      if (ts.isIdentifier(node.expression) && node.expression.text === 'require') {
        const firstArg = node.arguments[0];
        if (!firstArg || !ts.isStringLiteralLike(firstArg)) {
          violation = 'AST violation: dynamic require() with non-literal specifier is forbidden';
          return;
        }
      }
    }

    if (ts.isNewExpression(node)) {
      if (ts.isIdentifier(node.expression) && node.expression.text === 'Function') {
        violation = 'AST violation: dynamic Function constructor is forbidden in generated skills';
        return;
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return violation ? { passed: false, reason: violation } : { passed: true };
}

export type AuditableProposalText = {
  skillMdContent: string;
  implementationCode: string;
  testFileContent: string;
  instructions: string;
};

export type MorphogenesisAuditFinding = SkillAuditResult;

/**
 * Composite fail-closed auditor: forbidden token rules, prompt-injection
 * indicators, secret detection, and optional async custom auditors (e.g. a
 * governed model review). Each stage returns the same typed finding shape.
 */
export class MorphogenesisAuditorAdapter implements SkillAuditorPort<AuditableProposalText> {
  private readonly tokenAuditor: TokenSkillAuditorAdapter;
  private readonly customAuditors: readonly ((
    proposal: AuditableProposalText,
  ) => MorphogenesisAuditFinding | Promise<MorphogenesisAuditFinding>)[];

  constructor(input: {
    forbiddenRules: readonly TokenAuditRule[];
    customAuditors?: readonly ((
      proposal: AuditableProposalText,
    ) => MorphogenesisAuditFinding | Promise<MorphogenesisAuditFinding>)[];
  }) {
    this.tokenAuditor = new TokenSkillAuditorAdapter(input.forbiddenRules);
    this.customAuditors = input.customAuditors ?? [];
  }

  public async audit(proposal: AuditableProposalText): Promise<MorphogenesisAuditFinding> {
    const tokenAudit = this.tokenAuditor.audit(proposal);
    if (!tokenAudit.passed) {
      return tokenAudit;
    }

    const astAudit = auditTypeScriptAst(proposal.implementationCode);
    if (!astAudit.passed) {
      return astAudit;
    }

    const injectionFindings = detectPromptInjectionIndicators(proposal.instructions);
    if (injectionFindings.length > 0) {
      return { passed: false, reason: 'Adversarial violation: prompt injection pattern in instructions' };
    }

    const secretKinds = detectSecretKinds(
      `${proposal.skillMdContent}\n${proposal.implementationCode}\n${proposal.testFileContent}`,
    );
    if (secretKinds.length > 0) {
      return { passed: false, reason: `Adversarial violation: potential credentials detected (${secretKinds.join(', ')})` };
    }

    for (const auditor of this.customAuditors) {
      const finding = await auditor(proposal);
      if (!finding.passed) {
        return finding;
      }
    }

    return { passed: true };
  }
}
