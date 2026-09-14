export type SkillAuditFinding = {
  ruleId: string;
  summary: string;
};

export type SkillAuditResult = {
  passed: boolean;
  reason?: string;
  findings?: readonly SkillAuditFinding[];
};

/** Pluggable adversarial audit contract. Implementations may use tokens, AST, or a governed reviewer. */
export type SkillAuditorPort<Proposal> = {
  audit(proposal: Proposal): Promise<SkillAuditResult> | SkillAuditResult;
};

/** Isolated skill test execution contract. Implementations own sandboxing. */
export type SkillTestRunnerPort = {
  run(testContent: string, implContent: string): Promise<{ passed: boolean; error?: string }>;
};

/** Skill persistence contract. Domain never touches disk directly. */
export type SkillRegistryPort = {
  persist(skillId: string, files: Readonly<Record<string, string>>): void;
};
