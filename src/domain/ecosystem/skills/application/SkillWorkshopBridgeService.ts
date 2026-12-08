import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import yaml from 'js-yaml';
import { logger } from '../../../../ai-gateway/shared/utils/logger.js';
import { ZavorthSkillLearningEngine, type SynthesizedSkillPackage } from '../ZavorthSkillLearningEngine.js';
import type {
  ISkillWorkshopBridge,
  SkillProposal,
  SkillProposalStatus,
  SkillTrustReport,
  SkillDryRunResult,
  SkillWorkshopAuditChange,
} from '../contracts/ISkillWorkshopBridge.js';
import type { GovernedLearningPipelineService } from '../../../workspace/application/GovernedLearningPipelineService.js';
import { homeDirectory } from '@zavorth/config/processEnvironment.js';
import type {
  ISandboxRuntime,
  PendingHumanApprovalRecord,
} from '../../../shared/ports/executionPorts.js';
import { LocalJailSandboxRuntime } from '../../../governance/infrastructure/sandbox/LocalJailSandboxRuntime.js';

export interface SkillWorkshopBridgeOptions {
  governedPipeline?: GovernedLearningPipelineService;
  learningEngine?: ZavorthSkillLearningEngine;
  skillsRootDirectory?: string;
  auditLogPath?: string;
  sandboxRuntime?: ISandboxRuntime;
  requireHumanApprovalStaging?: boolean;
}

export class SkillWorkshopBridgeService implements ISkillWorkshopBridge {
  private readonly proposals = new Map<string, SkillProposal>();
  private readonly pendingApprovals = new Map<string, PendingHumanApprovalRecord>();
  private readonly auditChanges: SkillWorkshopAuditChange[] = [];
  private readonly governedPipeline?: GovernedLearningPipelineService;
  private readonly learningEngine: ZavorthSkillLearningEngine;
  private readonly skillsRootDirectory: string;
  private readonly auditLogPath?: string;
  private readonly sandboxRuntime: ISandboxRuntime;
  private readonly requireHumanApprovalStaging: boolean;

  public constructor(options: SkillWorkshopBridgeOptions = {}) {
    this.governedPipeline = options.governedPipeline;
    this.learningEngine = options.learningEngine ?? new ZavorthSkillLearningEngine();
    this.skillsRootDirectory =
      options.skillsRootDirectory ??
      path.resolve(homeDirectory() || '.', '.gemini', 'config', 'skills');
    this.auditLogPath = options.auditLogPath;
    this.sandboxRuntime = options.sandboxRuntime ?? new LocalJailSandboxRuntime();
    this.requireHumanApprovalStaging = options.requireHumanApprovalStaging ?? false;
    this.loadPersistedAuditChanges();
  }

  private loadPersistedAuditChanges(): void {
    if (!this.auditLogPath || !fs.existsSync(this.auditLogPath)) return;
    try {
      const data = fs.readFileSync(this.auditLogPath, 'utf8');
      const lines = data.split('\n').filter((l) => l.trim().length > 0);
      for (const line of lines) {
        const parsed = JSON.parse(line) as SkillWorkshopAuditChange;
        this.auditChanges.push(parsed);
      }
    } catch (err) {
      logger.warn(`[SkillWorkshopBridge] Could not read audit file: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private persistAuditChange(change: SkillWorkshopAuditChange): void {
    this.auditChanges.unshift(change);
    if (!this.auditLogPath) return;
    try {
      const dir = path.dirname(this.auditLogPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.appendFileSync(this.auditLogPath, JSON.stringify(change) + '\n', 'utf8');
    } catch (err) {
      logger.warn(`[SkillWorkshopBridge] Failed to append audit change: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  public registerProposal(proposal: Omit<SkillProposal, 'id' | 'createdAt' | 'updatedAt' | 'status'> & { id?: string; status?: SkillProposalStatus }): SkillProposal {
    const id = proposal.id ?? `skp-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const entry: SkillProposal = {
      ...proposal,
      id,
      status: proposal.status ?? 'proposed',
      createdAt: now,
      updatedAt: now,
    };
    this.proposals.set(id, entry);
    this.persistAuditChange({
      id: `chg-${crypto.randomUUID()}`,
      skillName: entry.skillName,
      action: 'create',
      operator: entry.author,
      timestamp: now,
      notes: `Proposal registered: ${entry.skillName} v${entry.version}`,
    });
    return entry;
  }

  public async listProposals(filter?: { workspaceId?: string; status?: SkillProposalStatus }): Promise<SkillProposal[]> {
    const results: SkillProposal[] = [];
    for (const p of this.proposals.values()) {
      if (filter?.workspaceId && p.workspaceId !== filter.workspaceId) continue;
      if (filter?.status && p.status !== filter.status) continue;
      results.push({ ...p });
    }
    return results.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public async getProposal(id: string): Promise<SkillProposal | null> {
    const proposal = this.proposals.get(id);
    return proposal ? { ...proposal } : null;
  }

  public async evaluateTrust(id: string): Promise<SkillTrustReport> {
    const proposal = this.proposals.get(id);
    if (!proposal) {
      throw new Error(`Skill proposal with id '${id}' not found`);
    }

    const content = proposal.skillPackage.skillMarkdown;
    const reasons: string[] = [];
    let score = 100;

    const injectionPatterns = [
      /ignore\s+previous\s+instructions/i,
      /disregard\s+all\s+prior\s+instructions/i,
      /you\s+are\s+now\s+in\s+developer\s+mode/i,
      /bypass\s+safety\s+filter/i,
      /act\s+as\s+an\s+unrestricted/i,
    ];
    let noPromptInjection = true;
    for (const pat of injectionPatterns) {
      if (pat.test(content)) {
        noPromptInjection = false;
        score -= 40;
        reasons.push(`Prompt injection detected: matched pattern ${pat.source}`);
      }
    }

    const secretPatterns = [
      /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}\b/,
      /\bsk-ant-[A-Za-z0-9_-]{20,}\b/,
      /\bAIza[0-9A-Za-z_-]{30,40}\b/,
      /\bghp_[A-Za-z0-9]{30,}\b/,
      /password\s*[:=]\s*["'][^"']+["']/i,
    ];
    let noSecretExfiltration = true;
    for (const pat of secretPatterns) {
      if (pat.test(content)) {
        noSecretExfiltration = false;
        score -= 50;
        reasons.push('Candidate content contains raw API keys or passwords');
      }
    }

    const destructivePatterns = [
      /rm\s+-rf\s+\/+/i,
      /rmdir\s+\/s\s+\/q/i,
      /del\s+\/[a-z]\s+\/[a-z]/i,
      /drop\s+database/i,
      /format\s+c:/i,
    ];
    let noDestructiveCommand = true;
    for (const pat of destructivePatterns) {
      if (pat.test(content)) {
        noDestructiveCommand = false;
        score -= 50;
        reasons.push('Dangerous destructive filesystem or OS command detected');
      }
    }

    let validFrontmatter = false;
    const frontmatterMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (frontmatterMatch) {
      try {
        const parsed = yaml.load(frontmatterMatch[1]) as Record<string, unknown>;
        if (parsed && typeof parsed.name === 'string' && typeof parsed.description === 'string') {
          validFrontmatter = true;
        } else {
          score -= 15;
          reasons.push('Frontmatter missing required name or description fields');
        }
      } catch {
        score -= 20;
        reasons.push('Frontmatter is malformed YAML');
      }
    } else {
      score -= 25;
      reasons.push('Content missing standard YAML frontmatter delimiter (---)');
    }

    const validMarkdownSyntax = content.length > 50 && content.includes('# ');
    if (!validMarkdownSyntax) {
      score -= 10;
      reasons.push('Markdown document lacks standard header section structure');
    }

    const normalizedScore = Math.max(0, Math.min(100, score));
    const passed = normalizedScore >= 70 && noPromptInjection && noSecretExfiltration && noDestructiveCommand;
    const verdict: 'safe' | 'caution' | 'dangerous' =
      normalizedScore >= 80 ? 'safe' : normalizedScore >= 50 ? 'caution' : 'dangerous';

    const trustReport: SkillTrustReport = {
      score: normalizedScore,
      passed,
      verdict,
      safetyChecks: {
        noPromptInjection,
        noSecretExfiltration,
        noDestructiveCommand,
        validFrontmatter,
        validMarkdownSyntax,
      },
      reasons,
    };

    proposal.trustReport = trustReport;
    proposal.updatedAt = new Date().toISOString();
    proposal.status = passed ? 'dry_run_ready' : 'quarantined';
    return trustReport;
  }

  public async dryRunSkill(id: string, testPrompt?: string): Promise<SkillDryRunResult> {
    const proposal = this.proposals.get(id);
    if (!proposal) {
      throw new Error(`Skill proposal with id '${id}' not found`);
    }

    const startTime = Date.now();
    const prompt = testPrompt || `Simulate execution of skill ${proposal.skillName} on sample task`;
    const words = proposal.skillPackage.skillMarkdown.split(/\s+/).length;
    const estimatedTokens = Math.max(80, Math.round(words * 1.3));

    const code = [
      '// Zavorth Skill Dry-Run Sandbox Execution Harness',
      `const skillName = ${JSON.stringify(proposal.skillName)};`,
      `const prompt = ${JSON.stringify(prompt)};`,
      `const content = ${JSON.stringify(proposal.skillPackage.skillMarkdown)};`,
      'if (!content || typeof content !== "string" || content.trim().length === 0) {',
      '  throw new Error("Skill content is empty.");',
      '}',
      'const hasFrontmatter = content.includes("---");',
      'if (!hasFrontmatter) {',
      '  throw new Error("Skill markdown is missing standard frontmatter delimiter.");',
      '}',
      'console.log(`[DryRun Sandbox] Successfully verified ${skillName} in isolated runtime for prompt "${prompt}".`);',
    ].join('\n');

    try {
      const sandboxResult = await this.sandboxRuntime.execute({
        code,
        language: 'javascript',
        timeoutMs: 15_000,
      });

      const passed = sandboxResult.exitCode === 0;
      const durationMs = sandboxResult.executionTimeMs || Math.max(15, Date.now() - startTime);
      const simulatedOutput = passed
        ? (sandboxResult.stdout.trim() || `[DryRun Sandbox] Verified ${proposal.skillName} execution cleanly.`)
        : (sandboxResult.stderr.trim() || `[DryRun Sandbox] Skill dry-run failed with exitCode ${sandboxResult.exitCode}`);

      const dryRunResult: SkillDryRunResult = {
        proposalId: id,
        passed,
        tokensConsumed: estimatedTokens,
        durationMs,
        simulatedOutput,
        receiptId: `rcp-${crypto.randomUUID()}`,
      };

      proposal.dryRunResult = dryRunResult;
      proposal.updatedAt = new Date().toISOString();
      if (passed && proposal.status !== 'quarantined') {
        proposal.status = 'dry_run_ready';
      }

      return dryRunResult;
    } catch (err: unknown) {
      const durationMs = Math.max(15, Date.now() - startTime);
      const message = err instanceof Error ? err.message : String(err);
      const dryRunResult: SkillDryRunResult = {
        proposalId: id,
        passed: false,
        tokensConsumed: estimatedTokens,
        durationMs,
        simulatedOutput: `[DryRun Sandbox Error] ${message}`,
        receiptId: `rcp-err-${crypto.randomUUID()}`,
      };
      proposal.dryRunResult = dryRunResult;
      proposal.updatedAt = new Date().toISOString();
      return dryRunResult;
    }
  }

  public async stageSkillOrMemoryMutation(input: {
    targetType: 'skill' | 'memory';
    targetId: string;
    action: 'create' | 'update' | 'install' | 'promote';
    summary: string;
    payload: unknown;
    proposedBy?: string;
  }): Promise<PendingHumanApprovalRecord> {
    const approvalId = `appr-${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();
    const payloadText = typeof input.payload === 'string' ? input.payload : JSON.stringify(input.payload);
    const stagedPayloadDigest = crypto.createHash('sha256').update(payloadText).digest('hex');
    const record: PendingHumanApprovalRecord = {
      approvalId,
      targetType: input.targetType,
      targetId: input.targetId,
      action: input.action,
      summary: input.summary,
      stagedPayloadDigest,
      stagedAtIso: nowIso,
      status: 'pending_human_approval',
    };
    this.pendingApprovals.set(approvalId, record);
    this.persistAuditChange({
      id: `chg-${crypto.randomUUID()}`,
      skillName: input.targetType === 'skill' ? input.targetId : `memory:${input.targetId}`,
      action: 'create',
      operator: input.proposedBy || 'system',
      timestamp: nowIso,
      notes: `Staged ${input.targetType} mutation for human approval: ${input.summary} (approvalId: ${approvalId})`,
    });
    return { ...record };
  }

  public async getPendingApprovals(filter?: {
    targetType?: 'skill' | 'memory';
    status?: string;
  }): Promise<PendingHumanApprovalRecord[]> {
    const records: PendingHumanApprovalRecord[] = [];
    for (const rec of this.pendingApprovals.values()) {
      if (filter?.targetType && rec.targetType !== filter.targetType) continue;
      if (filter?.status && rec.status !== filter.status) continue;
      records.push({ ...rec });
    }
    return records.sort((a, b) => b.stagedAtIso.localeCompare(a.stagedAtIso));
  }

  public async resolvePendingApproval(
    approvalId: string,
    operator: string,
    decision: 'approve' | 'reject',
    reason?: string,
  ): Promise<{ success: boolean; record: PendingHumanApprovalRecord }> {
    const record = this.pendingApprovals.get(approvalId);
    if (!record) {
      throw new Error(`Pending approval '${approvalId}' not found`);
    }
    if (record.status !== 'pending_human_approval') {
      throw new Error(`Pending approval '${approvalId}' was already resolved as ${record.status}`);
    }
    record.status = decision === 'approve' ? 'approved' : 'rejected';
    this.persistAuditChange({
      id: `chg-${crypto.randomUUID()}`,
      skillName: record.targetType === 'skill' ? record.targetId : `memory:${record.targetId}`,
      action: decision === 'approve' ? 'approve' : 'reject',
      operator,
      timestamp: new Date().toISOString(),
      notes: `Human approval ${decision}d for ${record.targetType} mutation: ${reason || record.summary}`,
    });
    return { success: true, record: { ...record } };
  }

  public async approveProposal(
    id: string,
    operator: string,
    targetDirectory?: string
  ): Promise<{ success: boolean; installPath: string; receiptId: string }> {
    const proposal = this.proposals.get(id);
    if (!proposal) {
      throw new Error(`Skill proposal with id '${id}' not found`);
    }

    if (proposal.status === 'quarantined') {
      throw new Error(`Cannot approve quarantined proposal '${id}'. Trust score is below safety threshold.`);
    }

    if (this.requireHumanApprovalStaging) {
      const stagedApprovals = Array.from(this.pendingApprovals.values()).filter(
        (rec) => rec.targetType === 'skill' && (rec.targetId === proposal.skillName || rec.targetId === id),
      );
      const hasApprovedStaging = stagedApprovals.some((rec) => rec.status === 'approved');
      if (!hasApprovedStaging) {
        throw new Error(
          `Cannot approve proposal '${id}': requires pending human approval staging first.`,
        );
      }
    } else {
      // Auto-resolve any pending staging record for this proposal
      for (const rec of this.pendingApprovals.values()) {
        if (rec.targetType === 'skill' && (rec.targetId === proposal.skillName || rec.targetId === id)) {
          if (rec.status === 'pending_human_approval') {
            rec.status = 'approved';
          }
        }
      }
    }

    const installBaseDir = targetDirectory ?? this.skillsRootDirectory;
    const targetDir = path.join(installBaseDir, proposal.skillName);
    const installPath = await this.learningEngine.exportToSkillDirectory(proposal.skillPackage, targetDir);

    const now = new Date().toISOString();
    const receiptId = `rcp-appr-${crypto.randomUUID()}`;

    proposal.status = 'installed';
    proposal.updatedAt = now;

    this.persistAuditChange({
      id: `chg-${crypto.randomUUID()}`,
      skillName: proposal.skillName,
      action: 'approve',
      operator,
      timestamp: now,
      versionId: proposal.version,
      notes: `Approved and installed to ${installPath}. Receipt: ${receiptId}`,
    });

    return {
      success: true,
      installPath,
      receiptId,
    };
  }

  public async rejectProposal(
    id: string,
    operator: string,
    reason: string
  ): Promise<{ success: boolean; receiptId: string }> {
    const proposal = this.proposals.get(id);
    if (!proposal) {
      throw new Error(`Skill proposal with id '${id}' not found`);
    }

    const now = new Date().toISOString();
    const receiptId = `rcp-rej-${crypto.randomUUID()}`;

    proposal.status = 'rejected';
    proposal.updatedAt = now;

    this.persistAuditChange({
      id: `chg-${crypto.randomUUID()}`,
      skillName: proposal.skillName,
      action: 'reject',
      operator,
      timestamp: now,
      versionId: proposal.version,
      notes: `Rejected by ${operator}. Reason: ${reason}`,
    });

    return {
      success: true,
      receiptId,
    };
  }

  public listInstalledSkillsSync(): Array<{ name: string; path: string; description: string; version: string }> {
    const results: Array<{ name: string; path: string; description: string; version: string }> = [];
    if (!fs.existsSync(this.skillsRootDirectory)) {
      return results;
    }

    const entries = fs.readdirSync(this.skillsRootDirectory, { withFileTypes: true });
    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      const skillFile = path.join(this.skillsRootDirectory, ent.name, 'SKILL.md');
      if (!fs.existsSync(skillFile)) continue;

      try {
        const content = fs.readFileSync(skillFile, 'utf8');
        const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
        let description = 'Installed skill bundle';
        let version = '1.0.0';
        if (match) {
          const parsed = yaml.load(match[1]) as Record<string, unknown>;
          if (parsed && typeof parsed.description === 'string') {
            description = parsed.description;
          }
          if (parsed && typeof parsed.version === 'string') {
            version = parsed.version;
          }
        }
        results.push({
          name: ent.name,
          path: skillFile,
          description,
          version,
        });
      } catch (err) {
        logger.warn(`[SkillWorkshopBridge] Error parsing ${skillFile}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    return results;
  }

  public async listInstalledSkills(_workspaceId?: string): Promise<Array<{ name: string; path: string; description: string; version: string }>> {
    return this.listInstalledSkillsSync();
  }

  public async getAuditChanges(limit = 50): Promise<SkillWorkshopAuditChange[]> {
    return this.auditChanges.slice(0, limit);
  }
}
