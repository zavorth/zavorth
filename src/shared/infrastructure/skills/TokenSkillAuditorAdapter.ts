import type {
  SkillAuditResult,
  SkillAuditorPort,
  SkillRegistryPort,
} from '../../../domain/ecosystem/skills/domain/SkillAuditPorts.js';

export type TokenAuditRule = {
  id: string;
  name: string;
  tokens: readonly string[];
};

export type AuditableSkillProposal = {
  skillMdContent: string;
  implementationCode: string;
  testFileContent: string;
};

/**
 * Token-based auditor behind the domain auditor port.
 * Rules are injected. Case-insensitive substring match, no pattern language.
 */
export class TokenSkillAuditorAdapter implements SkillAuditorPort<AuditableSkillProposal> {
  private readonly rules: readonly TokenAuditRule[];

  constructor(rules: readonly TokenAuditRule[] = []) {
    this.rules = rules;
  }

  public audit(proposal: AuditableSkillProposal): SkillAuditResult {
    const combined = `${proposal.skillMdContent}\n${proposal.implementationCode}\n${proposal.testFileContent}`.toLowerCase();
    for (const rule of this.rules) {
      if (rule.tokens.some((token) => combined.includes(token))) {
        return { passed: false, reason: `Adversarial violation: forbidden pattern detected (${rule.name})` };
      }
    }
    return { passed: true };
  }
}

/** In-memory skill file store behind the domain registry port. Doubles as a test fake. */
export class InMemorySkillRegistryAdapter implements SkillRegistryPort {
  private readonly files = new Map<string, Readonly<Record<string, string>>>();

  public persist(skillId: string, files: Readonly<Record<string, string>>): void {
    this.files.set(skillId, { ...files });
  }

  public read(skillId: string): Readonly<Record<string, string>> | undefined {
    return this.files.get(skillId);
  }
}
