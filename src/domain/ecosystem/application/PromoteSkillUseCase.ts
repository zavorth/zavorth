import type {
  SkillAuditorPort,
  SkillRegistryPort,
  SkillTestRunnerPort,
} from '../domain/SkillAuditPorts.js';

export type SkillProposalInput = {
  skillId: string;
  name: string;
  description: string;
  skillMdContent: string;
  implementationCode: string;
  testFileContent: string;
};

export type SkillPromotionStatus = 'promoted' | 'rejected_metadata' | 'rejected_audit' | 'rejected_test';

export type SkillPromotionResult = {
  skillId: string;
  status: SkillPromotionStatus;
  reason: string;
  testsPassed: boolean;
  promoted: boolean;
  events: [{ type: 'skill-evaluated'; skillId: string; status: SkillPromotionStatus }];
};

type PromoteSkillRuntime = {
  auditor: SkillAuditorPort<SkillProposalInput>;
  testRunner: SkillTestRunnerPort;
  registry?: SkillRegistryPort | null;
  assertionIndicators?: readonly string[];
};

/** Test-first promotion pipeline. Fail-closed at every gate. No disk access. */
export class PromoteSkillUseCase {
  private readonly auditor: SkillAuditorPort<SkillProposalInput>;
  private readonly testRunner: SkillTestRunnerPort;
  private readonly registry: SkillRegistryPort | null;
  private readonly assertionIndicators: readonly string[];

  constructor(runtime: PromoteSkillRuntime) {
    this.auditor = runtime.auditor;
    this.testRunner = runtime.testRunner;
    this.registry = runtime.registry || null;
    this.assertionIndicators = runtime.assertionIndicators || ['expect(', 'assert(', 'assert.', 'test(', 'it('];
  }

  public async evaluate(proposal: SkillProposalInput): Promise<SkillPromotionResult> {
    const done = (status: SkillPromotionStatus, reason: string, testsPassed: boolean, promoted: boolean): SkillPromotionResult => ({
      skillId: proposal.skillId,
      status,
      reason,
      testsPassed,
      promoted,
      events: [{ type: 'skill-evaluated', skillId: proposal.skillId, status }],
    });
    if (!proposal.name.trim() || !proposal.description.trim()) {
      return done('rejected_metadata', 'Skill proposal is missing required name or description.', false, false);
    }
    if (!this.assertionIndicators.some((indicator) => proposal.testFileContent.includes(indicator))) {
      return done('rejected_test', 'Unit test file contains no executable test assertions.', false, false);
    }
    const audit = await this.auditor.audit(proposal);
    if (!audit.passed) {
      return done('rejected_audit', audit.reason || 'Adversarial audit failed.', false, false);
    }
    const run = await this.testRunner.run(proposal.testFileContent, proposal.implementationCode);
    if (!run.passed) {
      return done('rejected_test', run.error || 'Skill test execution failed.', false, false);
    }
    if (this.registry) {
      this.registry.persist(proposal.skillId, {
        'SKILL.md': proposal.skillMdContent,
        'index.ts': proposal.implementationCode,
        'test.ts': proposal.testFileContent,
      });
      return done('promoted', 'Skill passed audit and tests and was persisted to the registry.', true, true);
    }
    return done('promoted', 'Skill passed audit and tests. No registry was injected.', true, false);
  }
}
