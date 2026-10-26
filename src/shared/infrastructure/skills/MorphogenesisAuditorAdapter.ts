import type { SkillAuditResult, SkillAuditorPort } from '../../../domain/ecosystem/skills/domain/SkillAuditPorts.js';
import { detectSecretKinds } from '../../../domain/security/SecretRedactionService.js';
import { detectPromptInjectionIndicators } from '../../../domain/security/UntrustedContent.js';
import { TokenSkillAuditorAdapter, type TokenAuditRule } from './TokenSkillAuditorAdapter.js';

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
