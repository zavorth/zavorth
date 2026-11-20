import type { SynthesizedSkillPackage } from '../../ecosystem/skills/ZavorthSkillLearningEngine.js';

export type SkillProposalStatus =
  | 'proposed'
  | 'evaluating'
  | 'quarantined'
  | 'dry_run_ready'
  | 'approved'
  | 'rejected'
  | 'installed';

export interface SkillTrustReport {
  score: number; // 0 to 100
  passed: boolean;
  verdict: 'safe' | 'caution' | 'dangerous';
  safetyChecks: {
    noPromptInjection: boolean;
    noSecretExfiltration: boolean;
    noDestructiveCommand: boolean;
    validFrontmatter: boolean;
    validMarkdownSyntax: boolean;
  };
  reasons: string[];
}

export interface SkillDryRunResult {
  proposalId: string;
  passed: boolean;
  tokensConsumed: number;
  durationMs: number;
  simulatedOutput: string;
  receiptId: string;
}

export interface SkillProposal {
  id: string;
  skillName: string;
  description: string;
  version: string;
  status: SkillProposalStatus;
  author: string;
  createdAt: string;
  updatedAt: string;
  trustReport?: SkillTrustReport;
  dryRunResult?: SkillDryRunResult;
  skillPackage: SynthesizedSkillPackage;
  workspaceId: string;
  sourceTrajectorySessionId?: string;
}

export interface SkillWorkshopAuditChange {
  id: string;
  skillName: string;
  action: 'create' | 'update' | 'archive' | 'restore' | 'approve' | 'reject';
  operator: string;
  timestamp: string;
  versionId?: string;
  notes?: string;
}

export interface ISkillWorkshopBridge {
  listProposals(filter?: { workspaceId?: string; status?: SkillProposalStatus }): Promise<SkillProposal[]>;
  getProposal(id: string): Promise<SkillProposal | null>;
  evaluateTrust(id: string): Promise<SkillTrustReport>;
  dryRunSkill(id: string, testPrompt?: string): Promise<SkillDryRunResult>;
  approveProposal(id: string, operator: string, targetDirectory?: string): Promise<{ success: boolean; installPath: string; receiptId: string }>;
  rejectProposal(id: string, operator: string, reason: string): Promise<{ success: boolean; receiptId: string }>;
  listInstalledSkills(workspaceId?: string): Promise<Array<{ name: string; path: string; description: string; version: string }>>;
  getAuditChanges(limit?: number): Promise<SkillWorkshopAuditChange[]>;
}
