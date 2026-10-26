import path from 'path';
import crypto from 'crypto';
import { SecurityAuditLogger } from '../domain/security/application/services/SecurityAuditLogger.js';
import { globalContainedSessionRegistry } from '../domain/security/sentinel/ContainedSessionRegistry.js';
import { LogRepository } from '../shared/infrastructure/storage/LogRepository.js';
import { WorkspaceResolver } from '../domain/security/WorkspaceResolver.js';
import { getUnifiedApprovalHarness } from '../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import type { MandateWorkspaceLimits } from '../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import {
  GitReversibilityProvider,
  ReversibilityProviderRegistry,
  type ReversibilityCoverage,
} from '../domain/governance/infrastructure/reversibility/ReversibilityProvider.js';

export interface WorkspaceTaskMandate {
  mandateId: string;
  workspaceId: string;
  taskId?: string; // Binds the mandate to the active task to prevent hijacking
  description: string;
  targetDirectories: string[]; // absolute canonical paths inside the active workspace
  allowedOperations: Array<
    | 'filesystem.read'
    | 'filesystem.write'
    | 'filesystem.mkdir'
    | 'filesystem.move' // Reserved but inactive
    | 'command.run'
  >;
  allowedBinaries: string[]; // e.g. ["git", "npm", "node", "pnpm", "yarn"]
  maxRiskLevel: 'LOW' | 'MEDIUM';
  allowPackageInstall: boolean;
  allowNetwork: boolean;
  /**
   * Open-ended validity of the mandate. Absent → the per-risk default
   * duration applies (30 minutes, capped by the absorbed ApprovalLease
   * risk ceilings).
   */
  vigency?: MandateVigency | null;
  /** Set when this mandate was delegated by an agent from a parent mandate. */
  parentMandateId?: string | null;
  /** The agent that requested this delegated mandate. */
  delegatedByAgent?: string | null;
  expiresAt: string; // '' when the mandate is valid until revoked
  createdAt: string;
}

export type MandateCapabilityTag =
  | 'workspace.read'
  | 'workspace.write'
  | 'command.run'
  | 'package.install'
  | 'shell.unrestricted'
  | 'network.external'
  | 'credentials'
  | 'delete.permanent';

export type MandateDelegationOutcome = {
  status: 'active' | 'approval_required' | 'attenuation_violation';
  mandate: WorkspaceTaskMandate | null;
  cardApprovalId: string | null;
  violations: string[];
  reason: string;
};

export type MandateVigency =
  | { kind: 'timestamp', at: number }
  | { kind: 'duration', ms: number }
  | { kind: 'until_revoked' };

/** Default mandate TTL (absorbs the previous fixed 30-minute expiry). */
export const MANDATE_DEFAULT_DURATION_MS = 30 * 60 * 1000;

/**
 * Per-risk duration ceilings for mandates, absorbing the ApprovalLeaseService
 * caps: safe/low leases cap at 24h, medium at 2h. A requested duration above
 * the ceiling is clamped down, never up.
 */
export const MANDATE_MAX_DURATION_MS_BY_RISK: Readonly<Record<'LOW' | 'MEDIUM', number>> = {
  LOW: 24 * 60 * 60 * 1000,
  MEDIUM: 2 * 60 * 60 * 1000,
};

/**
 * Workspace-plane task mandate store.
 *
 * Governance contract — deliberately OUTSIDE the channel approval spine
 * (ApprovalCoordinator / SurfaceCapabilityGate): mandates are propose →
 * activate → expire grants scoped to a workspace, a task id, explicit target
 * directories and binary allowlists, with every transition audit-logged and
 * path-hashed. Their lifecycle is driven by tools and dashboard routes, not by
 * chat prompts, so there is no prompt/dismiss machinery to migrate; folding
 * them into chat approval menus would let an ephemeral chat token stand in for
 * a directory-and-binary-scoped security grant. Decision logic stays here.
 */
export class WorkspaceTaskMandateService {
  private static instance: WorkspaceTaskMandateService | null = null;
  private readonly proposedByWorkspace: Map<string, WorkspaceTaskMandate> = new Map();
  private readonly activeByWorkspace: Map<string, WorkspaceTaskMandate> = new Map();
  private readonly delegatedByMandateId: Map<string, WorkspaceTaskMandate> = new Map();
  private readonly auditLogger: SecurityAuditLogger;
  private readonly now: () => number;
  private readonly reversibilityRegistry: ReversibilityProviderRegistry;

  constructor(
    auditLogger?: SecurityAuditLogger,
    now: () => number = Date.now,
    reversibilityRegistry?: ReversibilityProviderRegistry,
  ) {
    this.auditLogger = auditLogger || new SecurityAuditLogger(new LogRepository());
    this.now = now;
    this.reversibilityRegistry = reversibilityRegistry ?? new ReversibilityProviderRegistry([new GitReversibilityProvider()]);
  }

  public static getInstance(): WorkspaceTaskMandateService {
    if (!WorkspaceTaskMandateService.instance) {
      WorkspaceTaskMandateService.instance = new WorkspaceTaskMandateService();
    }
    return WorkspaceTaskMandateService.instance;
  }

  public static resetInstance(): void {
    WorkspaceTaskMandateService.instance = null;
  }

  private hashValue(val: string): string {
    const key = process.env.ZAVORTH_AUDIT_HASH_KEY;
    if (!key) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error('ZAVORTH_AUDIT_HASH_KEY environment variable is required in production.');
      }
      return crypto.createHmac('sha256', 'default-zavorth-mandate-key-please-change-in-production').update(val).digest('hex');
    }
    return crypto.createHmac('sha256', key).update(val).digest('hex');
  }

  private getRelativePath(absolutePath: string, workspaceRoot: string): string {
    const relative = path.relative(workspaceRoot, absolutePath);
    return relative.replace(/\\/g, '/');
  }

  /**
   * Proposes a mandate for a workspace.
   */
  public proposeMandate(
    workspaceId: string,
    mandateData: Omit<WorkspaceTaskMandate, 'mandateId' | 'expiresAt' | 'createdAt' | 'workspaceId'>
  ): WorkspaceTaskMandate {
    if (mandateData.vigency?.kind === 'timestamp') {
      if (!Number.isFinite(mandateData.vigency.at)) {
        throw new Error('Mandate vigency timestamp must be a finite epoch value.');
      }
      if (mandateData.vigency.at <= this.now()) {
        throw new Error('Mandate vigency timestamp must lie in the future (fail-closed: a mandate cannot be born dead).');
      }
    }
    const mandateId = `mandate-${crypto.randomUUID()}`;
    const createdAt = new Date(this.now()).toISOString();
    // Expiry will be calculated when approved/resolved. Setting a placeholder for now.
    const expiresAt = '';

    // Target directories must be validated to be inside workspaceRoot
    const workspaceRoot = WorkspaceResolver.resolve(workspaceId);
    const resolvedTargets = mandateData.targetDirectories.map(dir => {
      return WorkspaceResolver.ensurePathInsideWorkspace(workspaceRoot, dir);
    });

    const proposed: WorkspaceTaskMandate = {
      ...mandateData,
      workspaceId,
      targetDirectories: resolvedTargets,
      mandateId,
      expiresAt,
      createdAt
    };

    this.proposedByWorkspace.set(workspaceId, proposed);

    // Audit logs should not show absolute path complete
    const relativeTargets = proposed.targetDirectories.map(dir => this.getRelativePath(dir, workspaceRoot));
    const targetHashes = proposed.targetDirectories.map(dir => this.hashValue(dir));

    this.auditLogger.logWorkspaceEvent({
      event: 'workspace_task_mandate_requested',
      workspaceId,
      toolName: 'workspace.task_mandate',
      operation: 'propose',
      reason: proposed.description,
      metadata: {
        mandateId,
        taskId: proposed.taskId,
        targetDirectoriesRelative: relativeTargets,
        targetDirectoriesHashes: targetHashes,
        allowedOperations: proposed.allowedOperations,
        allowedBinaries: proposed.allowedBinaries,
        maxRiskLevel: proposed.maxRiskLevel,
        allowPackageInstall: proposed.allowPackageInstall,
        allowNetwork: proposed.allowNetwork,
        vigency: proposed.vigency ?? undefined
      }
    });

    return proposed;
  }

  /**
   * Resolves a proposed mandate (Approve / Deny).
   */
  public resolveMandate(workspaceId: string, approved: boolean): WorkspaceTaskMandate | null {
    const proposed = this.proposedByWorkspace.get(workspaceId);
    if (!proposed) {
      return null;
    }

    const workspaceRoot = WorkspaceResolver.resolve(workspaceId);
    const relativeTargets = proposed.targetDirectories.map(dir => this.getRelativePath(dir, workspaceRoot));
    const targetHashes = proposed.targetDirectories.map(dir => this.hashValue(dir));

    if (approved) {
      const vigencyResolution = this.resolveVigency(proposed);
      const active: WorkspaceTaskMandate = {
        ...proposed,
        expiresAt: vigencyResolution.expiresAt,
      };

      this.activeByWorkspace.set(workspaceId, active);
      this.proposedByWorkspace.delete(workspaceId);

      this.auditLogger.logWorkspaceEvent({
        event: 'workspace_task_mandate_approved',
        workspaceId,
        toolName: 'workspace.task_mandate',
        operation: 'resolve',
        reason: active.mandateId,
        metadata: {
          taskId: active.taskId,
          expiresAt: vigencyResolution.expiresAt,
          vigency: vigencyResolution.vigencyDescriptor,
          durationClampedToCap: vigencyResolution.clampedToCap,
          targetDirectoriesRelative: relativeTargets,
          targetDirectoriesHashes: targetHashes
        }
      });

      return active;
    } else {
      this.proposedByWorkspace.delete(workspaceId);

      this.auditLogger.logWorkspaceEvent({
        event: 'workspace_task_mandate_denied',
        workspaceId,
        toolName: 'workspace.task_mandate',
        operation: 'resolve',
        reason: proposed.mandateId,
        metadata: {
          taskId: proposed.taskId
        }
      });

      return null;
    }
  }

  /**
   * Revokes an active mandate. Delegated child mandates of the same workspace
   * cascade-revoke with it — a delegation can never outlive its parent grant.
   */
  public revokeMandate(workspaceId: string): void {
    const active = this.activeByWorkspace.get(workspaceId);
    this.activeByWorkspace.delete(workspaceId);
    this.proposedByWorkspace.delete(workspaceId);

    for (const [mandateId, delegated] of [...this.delegatedByMandateId.entries()]) {
      if (delegated.workspaceId !== workspaceId) {
        continue;
      }
      this.delegatedByMandateId.delete(mandateId);
      this.auditLogger.logWorkspaceEvent({
        event: 'workspace_task_mandate_delegation_revoked',
        workspaceId,
        toolName: 'workspace.task_mandate',
        operation: 'revoke-delegation',
        reason: mandateId,
        metadata: {
          parentMandateId: delegated.parentMandateId ?? undefined,
          delegatedByAgent: delegated.delegatedByAgent ?? undefined,
        },
      });
    }

    if (active) {
      this.auditLogger.logWorkspaceEvent({
        event: 'workspace_task_mandate_revoked',
        workspaceId,
        toolName: 'workspace.task_mandate',
        operation: 'revoke',
        reason: active.mandateId,
        metadata: {
          taskId: active.taskId
        }
      });
    }
  }

  public getProposedMandate(workspaceId: string): WorkspaceTaskMandate | null {
    return this.proposedByWorkspace.get(workspaceId) || null;
  }

  public getDelegatedMandate(mandateId: string): WorkspaceTaskMandate | null {
    return this.delegatedByMandateId.get(mandateId) || null;
  }

  /**
   * Derives the capability tags a delegation request actually carries from
   * its declared scope, so the harness consult judges the real capability
   * classes (never literal tool names).
   */
  private deriveCapabilityTags(scope: {
    allowedOperations: readonly string[];
    allowedBinaries: readonly string[];
    allowPackageInstall: boolean;
    allowNetwork: boolean;
  }): MandateCapabilityTag[] {
    const tags: MandateCapabilityTag[] = [];
    if (scope.allowedOperations.includes('filesystem.read')) {
      tags.push('workspace.read');
    }
    if (
      scope.allowedOperations.includes('filesystem.write') ||
      scope.allowedOperations.includes('filesystem.mkdir') ||
      scope.allowedOperations.includes('filesystem.move')
    ) {
      tags.push('workspace.write');
    }
    if (scope.allowedOperations.includes('command.run')) {
      tags.push('command.run');
      if (scope.allowedBinaries.includes('*')) {
        tags.push('shell.unrestricted');
      }
    }
    if (scope.allowPackageInstall) {
      tags.push('package.install');
    }
    if (scope.allowNetwork) {
      tags.push('network.external');
    }
    return tags;
  }

  /**
   * Delegates the active mandate to a child agent scope with Strict
   * Attenuation: the delegated scope may only restrict or keep the parent
   * scope, never widen it. An amplified delegation is refused outright
   * (fail-closed). The CORRECTION D invariant lives in the harness consult:
   * unrestricted shell, external network, credentials and permanent deletion
   * always produce an operator card — a clean delegation history never
   * waives it. Non-invariolate attenuated delegations activate immediately.
   */
  public delegateMandate(
    workspaceId: string,
    delegation: {
      parentMandateId: string;
      description: string;
      targetDirectories: string[];
      allowedOperations: WorkspaceTaskMandate['allowedOperations'];
      allowedBinaries: string[];
      maxRiskLevel: 'LOW' | 'MEDIUM';
      allowPackageInstall: boolean;
      allowNetwork: boolean;
      delegatedByAgent: string;
      cleanHistory: boolean;
      vigency?: MandateVigency | null;
      taskId?: string;
    },
  ): MandateDelegationOutcome {
    const parent = this.getActiveMandate(workspaceId);
    if (!parent || parent.mandateId !== delegation.parentMandateId) {
      return {
        status: 'attenuation_violation',
        mandate: null,
        cardApprovalId: null,
        violations: ['parent mandate is not active for this workspace'],
        reason: 'Parent mandate is not active; delegation refused (fail-closed).',
      };
    }

    const workspaceRoot = WorkspaceResolver.resolve(workspaceId);
    const childLimits: MandateWorkspaceLimits = {
      targetDirectories: delegation.targetDirectories.map((dir) =>
        WorkspaceResolver.ensurePathInsideWorkspace(workspaceRoot, dir),
      ),
      allowedOperations: delegation.allowedOperations,
      allowedBinaries: delegation.allowedBinaries,
      maxRiskLevel: delegation.maxRiskLevel,
      allowPackageInstall: delegation.allowPackageInstall,
      allowNetwork: delegation.allowNetwork,
    };
    const parentLimits: MandateWorkspaceLimits = {
      targetDirectories: parent.targetDirectories,
      allowedOperations: parent.allowedOperations,
      allowedBinaries: parent.allowedBinaries,
      maxRiskLevel: parent.maxRiskLevel,
      allowPackageInstall: parent.allowPackageInstall,
      allowNetwork: parent.allowNetwork,
    };

    const derivedTags = this.deriveCapabilityTags(childLimits);
    const consult = getUnifiedApprovalHarness().consultMandateDelegation({
      capabilityTags: derivedTags,
      parentMandateLimits: parentLimits,
      childMandateLimits: childLimits,
      cleanHistory: delegation.cleanHistory,
    });

    if (consult.status === 'attenuation_violation') {
      this.auditLogger.logWorkspaceEvent({
        event: 'workspace_task_mandate_delegation_refused',
        workspaceId,
        toolName: 'workspace.task_mandate',
        operation: 'delegate',
        reason: consult.reason,
        metadata: {
          parentMandateId: parent.mandateId,
          violations: consult.reason,
          delegatedByAgent: delegation.delegatedByAgent,
        },
      });
      return {
        status: 'attenuation_violation',
        mandate: null,
        cardApprovalId: null,
        violations: [consult.reason],
        reason: consult.reason,
      };
    }

    const mandateId = `mandate-${crypto.randomUUID()}`;
    const createdAt = new Date(this.now()).toISOString();
    const child: WorkspaceTaskMandate = {
      mandateId,
      workspaceId,
      taskId: delegation.taskId ?? parent.taskId,
      description: delegation.description,
      targetDirectories: [...childLimits.targetDirectories],
      allowedOperations: [...delegation.allowedOperations],
      allowedBinaries: [...delegation.allowedBinaries],
      maxRiskLevel: childLimits.maxRiskLevel,
      allowPackageInstall: childLimits.allowPackageInstall,
      allowNetwork: childLimits.allowNetwork,
      vigency: delegation.vigency ?? null,
      parentMandateId: parent.mandateId,
      delegatedByAgent: delegation.delegatedByAgent,
      expiresAt: '',
      createdAt,
    };
    const vigencyResolution = this.resolveVigency(child);
    child.expiresAt = vigencyResolution.expiresAt;

    if (consult.status === 'approval_required') {
      const card = getUnifiedApprovalHarness().registerDelegationMandateCard({
        childAgentId: delegation.delegatedByAgent,
        parentAgentId: null,
        requestedCapability: derivedTags.join(', ') || 'workspace:mandate:delegation',
        reason: consult.reason,
        sessionId: workspaceId,
      });
      this.auditLogger.logWorkspaceEvent({
        event: 'workspace_task_mandate_delegation_card_required',
        workspaceId,
        toolName: 'workspace.task_mandate',
        operation: 'delegate',
        reason: consult.reason,
        metadata: {
          parentMandateId: parent.mandateId,
          childMandateId: mandateId,
          delegatedByAgent: delegation.delegatedByAgent,
          invariolateTags: [...consult.invariolateTags],
          cardApprovalId: card.approvalId,
        },
      });
      return {
        status: 'approval_required',
        mandate: null,
        cardApprovalId: card.approvalId,
        violations: [],
        reason: consult.reason,
      };
    }

    this.delegatedByMandateId.set(mandateId, child);
    this.auditLogger.logWorkspaceEvent({
      event: 'workspace_task_mandate_delegated',
      workspaceId,
      toolName: 'workspace.task_mandate',
      operation: 'delegate',
      reason: mandateId,
      metadata: {
        parentMandateId: parent.mandateId,
        childMandateId: mandateId,
        delegatedByAgent: delegation.delegatedByAgent,
        capabilityTags: derivedTags,
        expiresAt: child.expiresAt,
        targetDirectoriesRelative: child.targetDirectories.map((dir) => this.getRelativePath(dir, workspaceRoot)),
      },
    });
    return {
      status: 'active',
      mandate: child,
      cardApprovalId: null,
      violations: [],
      reason: consult.reason,
    };
  }

  /**
   * Resolves the effective expiry for an approved mandate from its declared
   * vigency. Absent vigency keeps the historical 30-minute default duration;
   * explicit durations are clamped down to the per-risk ceiling absorbed from
   * the ApprovalLeaseService caps; timestamps must point at the future
   * (fail-closed refusal otherwise); until_revoked mandates carry an empty
   * expiresAt that getActiveMandate treats as no time-based expiry.
   */
  private resolveVigency(mandate: WorkspaceTaskMandate): {
    expiresAt: string;
    vigencyDescriptor: { kind: 'timestamp' | 'duration' | 'until_revoked' | 'default_duration' };
    clampedToCap: boolean;
  } {
    const vigency = mandate.vigency ?? null;
    if (!vigency) {
      return {
        expiresAt: new Date(this.now() + MANDATE_DEFAULT_DURATION_MS).toISOString(),
        vigencyDescriptor: { kind: 'default_duration' },
        clampedToCap: false,
      };
    }
    if (vigency.kind === 'until_revoked') {
      return {
        expiresAt: '',
        vigencyDescriptor: { kind: 'until_revoked' },
        clampedToCap: false,
      };
    }
    if (vigency.kind === 'timestamp') {
      if (!Number.isFinite(vigency.at)) {
        throw new Error('Mandate vigency timestamp must be a finite epoch value.');
      }
      if (vigency.at <= this.now()) {
        throw new Error('Mandate vigency timestamp must lie in the future (fail-closed: a mandate cannot be born dead).');
      }
      return {
        expiresAt: new Date(vigency.at).toISOString(),
        vigencyDescriptor: { kind: 'timestamp' },
        clampedToCap: false,
      };
    }
    const cap = MANDATE_MAX_DURATION_MS_BY_RISK[mandate.maxRiskLevel] ?? MANDATE_DEFAULT_DURATION_MS;
    const effectiveMs = Math.max(0, Math.min(vigency.ms, cap));
    return {
      expiresAt: new Date(this.now() + effectiveMs).toISOString(),
      vigencyDescriptor: { kind: 'duration' },
      clampedToCap: vigency.ms > cap,
    };
  }

  public getActiveMandate(workspaceId: string): WorkspaceTaskMandate | null {
    const mandate = this.activeByWorkspace.get(workspaceId);
    if (!mandate) {
      return null;
    }

    // until_revoked mandates carry an empty expiresAt: only an explicit
    // revokeMandate call (or workspace trust revocation) can retire them.
    const isUntilRevoked = mandate.vigency?.kind === 'until_revoked';
    const expiryMs = Date.parse(mandate.expiresAt);

    // Expired check using numeric parse; empty/invalid expiry only stays
    // alive for explicit until_revoked mandates (fail-closed otherwise).
    if (!isUntilRevoked && !Number.isNaN(expiryMs) && this.now() > expiryMs) {
      this.activeByWorkspace.delete(workspaceId);

      this.auditLogger.logWorkspaceEvent({
        event: 'workspace_task_mandate_expired',
        workspaceId,
        toolName: 'workspace.task_mandate',
        operation: 'check-expiry',
        reason: mandate.mandateId,
        metadata: {
          taskId: mandate.taskId
        }
      });
      return null;
    }

    return mandate;
  }

  public checkCommandApproval(
    workspaceId: string,
    workspaceRoot: string,
    command: string,
    cwd: string,
    riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
  ): { allowed: boolean; reason: string; blockFallback: boolean } {
    if (globalContainedSessionRegistry.isRestricted({ workspaceId })) {
      return {
        allowed: false,
        reason: 'Workspace is contained: mandate auto-approval suspended, a signed human re-proof card is required.',
        blockFallback: true,
      };
    }
    const policy = this.resolveCommandApprovalPolicy(workspaceId, workspaceRoot, command, cwd, riskLevel);
    const consult = getUnifiedApprovalHarness().consultWorkspaceTaskMandate({
      workspaceId,
      operation: 'command.run',
      policy: { approved: policy.allowed, reason: policy.reason },
    });
    return { allowed: consult.autoApproved, reason: consult.reason, blockFallback: policy.blockFallback };
  }

  private resolveCommandApprovalPolicy(
    workspaceId: string,
    workspaceRoot: string,
    command: string,
    cwd: string,
    riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
  ): { allowed: boolean; reason: string; blockFallback: boolean } {
    const activeMandate = this.getActiveMandate(workspaceId);
    if (!activeMandate) {
      return { allowed: false, reason: 'No active mandate', blockFallback: false };
    }

    // Check operation
    if (!activeMandate.allowedOperations.includes('command.run')) {
      this.logScopeViolation(workspaceId, activeMandate, 'command', 'command.run is not allowed by mandate');
      return { allowed: false, reason: 'command.run not permitted by mandate', blockFallback: true };
    }

    // Risk level checks
    let riskAllowed = false;
    if (activeMandate.maxRiskLevel === 'MEDIUM') {
      riskAllowed = riskLevel === 'LOW' || riskLevel === 'MEDIUM';
    } else {
      riskAllowed = riskLevel === 'LOW';
    }

    if (!riskAllowed) {
      this.logScopeViolation(workspaceId, activeMandate, 'command', `Risk level ${riskLevel} exceeds maxRiskLevel ${activeMandate.maxRiskLevel}`);
      return { allowed: false, reason: `Risk level ${riskLevel} exceeds mandate maxRiskLevel`, blockFallback: true };
    }

    // Parse binary name
    const parsed = this.parseCommand(command);
    if (!parsed) {
      this.logScopeViolation(workspaceId, activeMandate, 'command', `Failed to parse command binary: ${command}`);
      return { allowed: false, reason: 'Command parsing failed', blockFallback: true };
    }

    const binaryBase = path.basename(parsed.binary).replace(/\.(exe|cmd|bat)$/i, '').toLowerCase();

    // Check allowed binaries
    const isBinaryAllowed = activeMandate.allowedBinaries.some(b => b.toLowerCase() === binaryBase);
    if (!isBinaryAllowed) {
      this.logScopeViolation(workspaceId, activeMandate, 'command', `Binary '${binaryBase}' is not allowed by mandate`);
      return { allowed: false, reason: `Binary '${binaryBase}' not allowed by mandate`, blockFallback: true };
    }

    // Check target directory for execution cwd
    const isCwdAllowed = this.isPathInTargetDirectories(cwd, activeMandate.targetDirectories);
    if (!isCwdAllowed) {
      const relCwd = this.getRelativePath(cwd, workspaceRoot);
      this.logScopeViolation(workspaceId, activeMandate, 'command', `Cwd '${relCwd}' is outside targetDirectories`);
      return { allowed: false, reason: 'Cwd is outside mandate target directories', blockFallback: true };
    }

    // Network / package checks
    const isPkgInstall = this.isPackageInstallCommand(command);
    const isNetwork = this.isNetworkCommand(command);

    if (isPkgInstall && !activeMandate.allowPackageInstall) {
      this.logScopeViolation(workspaceId, activeMandate, 'command', 'Package install is not allowed by mandate');
      return { allowed: false, reason: 'Package install command not allowed by mandate', blockFallback: true };
    }

    if (isNetwork && !activeMandate.allowNetwork) {
      this.logScopeViolation(workspaceId, activeMandate, 'command', 'Network operations are not allowed by mandate');
      return { allowed: false, reason: 'Network command not allowed by mandate', blockFallback: true };
    }

    // Log auto approval event
    const commandHash = this.hashValue(command);
    this.auditLogger.logWorkspaceEvent({
      event: 'command_auto_approved_by_task_mandate',
      workspaceId,
      toolName: 'workspace.command.propose',
      operation: 'command-check',
      reason: activeMandate.mandateId,
      metadata: {
        commandHash,
        taskId: activeMandate.taskId
      }
    });

    return { allowed: true, reason: 'Auto-approved by active task mandate', blockFallback: true };
  }

  public checkWriteApproval(
    workspaceId: string,
    workspaceRoot: string,
    absolutePath: string,
    operation: 'filesystem.write' | 'filesystem.mkdir' | 'filesystem.move'
  ): { allowed: boolean; reason: string; blockFallback: boolean } {
    if (globalContainedSessionRegistry.isRestricted({ workspaceId })) {
      return {
        allowed: false,
        reason: 'Workspace is contained: mandate auto-approval suspended, a signed human re-proof card is required.',
        blockFallback: true,
      };
    }
    const policy = this.resolveWriteApprovalPolicy(workspaceId, workspaceRoot, absolutePath, operation);
    const consult = getUnifiedApprovalHarness().consultWorkspaceTaskMandate({
      workspaceId,
      operation,
      policy: { approved: policy.allowed, reason: policy.reason },
    });
    return { allowed: consult.autoApproved, reason: consult.reason, blockFallback: policy.blockFallback };
  }

  private resolveWriteApprovalPolicy(
    workspaceId: string,
    workspaceRoot: string,
    absolutePath: string,
    operation: 'filesystem.write' | 'filesystem.mkdir' | 'filesystem.move'
  ): { allowed: boolean; reason: string; blockFallback: boolean } {
    const activeMandate = this.getActiveMandate(workspaceId);
    if (!activeMandate) {
      return { allowed: false, reason: 'No active mandate', blockFallback: false };
    }

    // Check operation
    if (!activeMandate.allowedOperations.includes(operation)) {
      this.logScopeViolation(workspaceId, activeMandate, operation, `${operation} is not in allowedOperations`);
      return { allowed: false, reason: `${operation} not permitted by mandate`, blockFallback: true };
    }

    // filesystem.move is reserved but inactive
    if (operation === 'filesystem.move') {
      this.logScopeViolation(workspaceId, activeMandate, operation, 'filesystem.move is reserved but inactive in this phase');
      return { allowed: false, reason: 'filesystem.move is reserved but inactive', blockFallback: true };
    }

    // Check target directories
    const isPathAllowed = this.isPathInTargetDirectories(absolutePath, activeMandate.targetDirectories);
    if (!isPathAllowed) {
      const relPath = this.getRelativePath(absolutePath, workspaceRoot);
      this.logScopeViolation(workspaceId, activeMandate, operation, `Path '${relPath}' is outside targetDirectories`);
      return { allowed: false, reason: 'Path is outside mandate target directories', blockFallback: true };
    }

    // Reversibility lock: dispensing approval for an in-zone write REQUIRES an
    // active, clean ReversibilityProvider (git or shadow stash) covering the
    // path. Without coverage the write degrades honestly to a one-shot
    // approval card — no provider coverage is ever faked.
    const coverage: ReversibilityCoverage | null = this.reversibilityRegistry.coversWriteTo(workspaceRoot, absolutePath);
    if (!coverage) {
      this.auditLogger.logWorkspaceEvent({
        event: 'workspace_write_reversibility_degraded',
        workspaceId,
        toolName: 'workspace.filesystem.write',
        operation,
        reason: activeMandate.mandateId,
        metadata: {
          taskId: activeMandate.taskId,
          pathHash: this.hashValue(absolutePath),
          providers: this.reversibilityRegistry.listProviders().map((provider) => provider.id),
        },
      });
      return {
        allowed: false,
        reason: 'No active reversibility provider covers this path; a one-shot write approval card is required.',
        blockFallback: true,
      };
    }

    // Log auto approval event
    const pathHash = this.hashValue(absolutePath);
    const pathSuffix = path.basename(absolutePath);

    this.auditLogger.logWorkspaceEvent({
      event: 'filesystem_write_auto_approved_by_task_mandate',
      workspaceId,
      toolName: 'workspace.filesystem.write',
      operation,
      reason: activeMandate.mandateId,
      metadata: {
        pathHash,
        pathSuffix,
        taskId: activeMandate.taskId,
        reversibilityProviderId: coverage.providerId,
        reversibilityReason: coverage.reason,
      }
    });

    return { allowed: true, reason: `Auto-approved by active task mandate: ${operation}`, blockFallback: true };
  }

  private isPathInTargetDirectories(absolutePath: string, targetDirectories: string[]): boolean {
    const normPath = path.normalize(absolutePath).toLowerCase();
    return targetDirectories.some(dir => {
      const normDir = path.normalize(dir).toLowerCase();
      const relative = path.relative(normDir, normPath);
      return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
    });
  }

  private logScopeViolation(workspaceId: string, mandate: WorkspaceTaskMandate, operationType: string, detail: string): void {
    this.auditLogger.logWorkspaceEvent({
      event: 'task_mandate_scope_violation',
      workspaceId,
      toolName: 'workspace.task_mandate',
      operation: operationType,
      reason: detail,
      metadata: {
        mandateId: mandate.mandateId,
        taskId: mandate.taskId,
        expiresAt: mandate.expiresAt
      }
    });
  }

  private isPackageInstallCommand(command: string): boolean {
    const trimmed = command.trim().toLowerCase();
    const parts = trimmed.split(/\s+/u);
    const binary = parts[0] ? path.basename(parts[0]).replace(/\.(exe|cmd|bat)$/i, '') : '';
    const action = parts[1] || '';
    return ['npm', 'pnpm', 'yarn'].includes(binary) && ['install', 'i'].includes(action);
  }

  private isNetworkCommand(command: string): boolean {
    const trimmed = command.toLowerCase();
    return trimmed.includes('http://') || trimmed.includes('https://') || trimmed.includes('ftp://')
      || trimmed.includes('ping ') || trimmed.includes('git clone') || trimmed.includes('git pull')
      || trimmed.includes('git push') || trimmed.includes('git fetch');
  }

  private parseCommand(command: string): { binary: string; args: string[] } | null {
    const tokens: string[] = [];
    let current = '';
    let quote: '"' | "'" | null = null;

    for (let index = 0; index < command.length; index += 1) {
      const char = command[index];
      if ((char === '"' || char === "'") && !quote) {
        quote = char;
        continue;
      }
      if (quote === char) {
        quote = null;
        continue;
      }
      if (!quote && /\s/u.test(char)) {
        if (current) {
          tokens.push(current);
          current = '';
        }
        continue;
      }
      current += char;
    }

    if (quote) {
      return null;
    }
    if (current) {
      tokens.push(current);
    }
    if (tokens.length === 0) {
      return null;
    }

    return {
      binary: tokens[0],
      args: tokens.slice(1),
    };
  }
}
