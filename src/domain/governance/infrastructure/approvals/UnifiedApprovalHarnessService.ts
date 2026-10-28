import { v4 as randomUUID } from 'uuid';
import { logger } from '../../../../logger.js';
import type { ApprovalPostureRiskLevel } from '../../posture/ApprovalPostureContract.js';
import type {
  ActorContext,
  AdvanceUnifiedApprovalInput,
  ApprovalChoice,
  ApprovalReceipt,
  EvaluateApprovalInput,
  EvaluateApprovalResult,
  GrantScope,
  UnifiedStandingGrant,
} from '../../../../contracts/approval/UnifiedApprovalContract.js';
import type { ApprovalSnapshotStore } from '../../../../contracts/approval/ApprovalPersistenceContract.js';
import {
  type SystemLifecycleBus,
  getSystemLifecycleBus,
} from '../lifecycle/SystemLifecycleBus.js';
import {
  OrderedApprovalQueueService,
  type ApprovalChoice as LegacyApprovalChoice,
  type EnqueueApprovalInput,
  type OrderedApprovalItem,
} from '../../../../application/governance/OrderedApprovalQueueService.js';
import {
  ApprovalLeaseService,
  type ApprovalLeaseEvaluation,
} from '../../approval-leases/ApprovalLeaseService.js';
import type {
  ApprovalLease,
  ApprovalLeaseRiskClass,
} from '../../approval-leases/ApprovalLeaseTypes.js';
import type { ApprovalLeaseQuery } from '../../approval-leases/ApprovalLeasePolicy.js';
import {
  ApprovalCoordinator,
  type PendingApprovalRegistrationInput,
  type PendingApprovalRegistration,
  type ApprovalPresenterDismissal,
} from './ApprovalCoordinator.js';
import type { IGrantVaultStore } from '../../../../contracts/approval/GrantVaultContract.js';
import { GrantVaultSqliteStore } from './GrantVaultSqliteStore.js';
import { TrustLedgerService } from '../trust/TrustLedgerService.js';

export const RISK_MAX_DURATION_MINUTES: Readonly<Record<ApprovalPostureRiskLevel, number>> = {
  safe: 1440,
  low: 1440,
  medium: 120,
  high: 15,
  critical: 0,
  unknown: 0,
};

/**
 * Semantic TTL for PENDING approval decisions, derived from the standing
 * grant cap table above. The grant table maps critical/unknown to 0 (never
 * concede a standing grant), but a pending decision still needs a live
 * operator window — those tiers reuse the tightest non-zero cap instead, so
 * a critical request expires in minutes rather than being born dead.
 */
export const PENDING_APPROVAL_TTL_MINUTES: Readonly<Record<ApprovalPostureRiskLevel, number>> = {
  safe: RISK_MAX_DURATION_MINUTES.safe,
  low: RISK_MAX_DURATION_MINUTES.low,
  medium: RISK_MAX_DURATION_MINUTES.medium,
  high: RISK_MAX_DURATION_MINUTES.high,
  critical: RISK_MAX_DURATION_MINUTES.high,
  unknown: RISK_MAX_DURATION_MINUTES.high,
};

export interface UnifiedApprovalHarnessOptions {
  readonly lifecycleBus?: SystemLifecycleBus;
  readonly queueService?: OrderedApprovalQueueService;
  readonly leaseService?: ApprovalLeaseService;
  readonly coordinator?: ApprovalCoordinator;
  readonly grantStore?: IGrantVaultStore;
  readonly trustLedger?: TrustLedgerService;
}

export interface ParsedOtherResult {
  readonly choice: ApprovalChoice;
  readonly scope: GrantScope;
  readonly durationMinutes?: number;
  readonly resolved: boolean;
  readonly reason?: string;
}

export interface SurfaceApprovalCommand {
  readonly surface: string;
  readonly rawInput: string;
  readonly approvalId?: string;
}

export function matchesNamespacePattern(pattern: string, actionName: string): boolean {
  const normPattern = String(pattern || '').trim().toLowerCase();
  const normAction = String(actionName || '').trim().toLowerCase();

  if (normPattern === '*' || normPattern === normAction) {
    return true;
  }
  if (normPattern.endsWith(':*')) {
    const prefix = normPattern.slice(0, -2);
    return normAction === prefix || normAction.startsWith(`${prefix}:`);
  }
  if (normPattern.endsWith('*')) {
    const prefix = normPattern.slice(0, -1);
    return normAction.startsWith(prefix);
  }
  if (normPattern.endsWith(':')) {
    return normAction.startsWith(normPattern);
  }
  return false;
}

export function matchesRevokePrefix(prefix: string, grantNamespace: string): boolean {
  const normPrefix = String(prefix || '').trim().toLowerCase();
  const normGrant = String(grantNamespace || '').trim().toLowerCase();

  if (normPrefix === '*' || normPrefix === normGrant) {
    return true;
  }
  if (normPrefix.endsWith(':*')) {
    const root = normPrefix.slice(0, -2);
    return normGrant === root || normGrant.startsWith(`${root}:`);
  }
  if (normPrefix.endsWith('*')) {
    const root = normPrefix.slice(0, -1);
    return normGrant.startsWith(root);
  }
  if (normPrefix.endsWith(':')) {
    return normGrant.startsWith(normPrefix);
  }
  return normGrant.startsWith(normPrefix);
}

/**
 * Capability tags that NEVER admit auto-approval on a delegated mandate,
 * regardless of how clean the delegation chain history is (CORRECTION D):
 * unrestricted shell, external network, credentials and permanent deletion
 * always degrade to an operator confirmation card.
 */
export const INVARIOLABLE_MANDATE_CAPABILITY_TAGS: readonly string[] = [
  'shell.unrestricted',
  'network.external',
  'credentials',
  'delete.permanent',
] as const;

export type MandateWorkspaceLimits = {
  readonly targetDirectories: readonly string[];
  readonly allowedOperations: readonly string[];
  readonly allowedBinaries: readonly string[];
  readonly maxRiskLevel: 'LOW' | 'MEDIUM';
  readonly allowPackageInstall: boolean;
  readonly allowNetwork: boolean;
};

export type MandateDelegationConsultResult = {
  readonly autoApproved: boolean;
  readonly status: 'active' | 'approval_required' | 'attenuation_violation';
  readonly cardRequired: boolean;
  readonly reason: string;
  readonly invariolateTags: readonly string[];
};

function isPathWithinTargets(absolutePath: string, targets: readonly string[]): boolean {
  const normPath = absolutePath.toLowerCase();
  return targets.some((target) => {
    const normTarget = target.toLowerCase();
    if (normPath === normTarget) {
      return true;
    }
    return normPath.startsWith(`${normTarget}/`) || normPath.startsWith(`${normTarget}\\`);
  });
}

function riskOrdinal(level: 'LOW' | 'MEDIUM'): number {
  return level === 'MEDIUM' ? 1 : 0;
}

/**
 * Strict attenuation check for a delegated mandate scope: the child may only
 * restrict or keep the parent scope — every child operation/binary must
 * exist in the parent sets, every child target must lie inside the parent
 * targets, the child risk ceiling may not exceed the parent's, and the
 * child flags may only be true where the parent's already are.
 */
export function isAttenuatedMandateScope(parent: MandateWorkspaceLimits, child: MandateWorkspaceLimits): {
  attenuated: boolean;
  violations: string[];
} {
  const violations: string[] = [];
  for (const operation of child.allowedOperations) {
    if (!parent.allowedOperations.includes(operation)) {
      violations.push(`operation "${operation}" is not part of the parent mandate`);
    }
  }
  for (const binary of child.allowedBinaries) {
    if (!parent.allowedBinaries.includes(binary)) {
      violations.push(`binary "${binary}" is not part of the parent mandate allowlist`);
    }
  }
  for (const target of child.targetDirectories) {
    if (!isPathWithinTargets(target, parent.targetDirectories)) {
      violations.push('target directory lies outside the parent mandate targets');
    }
  }
  if (riskOrdinal(child.maxRiskLevel) > riskOrdinal(parent.maxRiskLevel)) {
    violations.push('risk ceiling exceeds the parent mandate ceiling');
  }
  if (child.allowPackageInstall && !parent.allowPackageInstall) {
    violations.push('package install was not conceded by the parent mandate');
  }
  if (child.allowNetwork && !parent.allowNetwork) {
    violations.push('network access was not conceded by the parent mandate');
  }
  return { attenuated: violations.length === 0, violations };
}

export type ApprovalReceiptSink = (receipt: ApprovalReceipt) => void;
const registeredReceiptSinks: ApprovalReceiptSink[] = [];

export function registerApprovalReceiptSink(sink: ApprovalReceiptSink): () => void {
  registeredReceiptSinks.push(sink);
  return () => {
    const index = registeredReceiptSinks.indexOf(sink);
    if (index >= 0) {
      registeredReceiptSinks.splice(index, 1);
    }
  };
}

export function clearApprovalReceiptSinks(): void {
  registeredReceiptSinks.length = 0;
}

function emitApprovalReceipt(receipt: ApprovalReceipt): void {
  for (const sink of [...registeredReceiptSinks]) {
    try {
      sink(receipt);
    } catch (error: unknown) {
      logger.warn('[UnifiedApprovalHarness] Receipt sink failure isolated from decision flow:', error);
    }
  }
}

export interface HarnessPendingApprovalRecord {
  readonly approvalId: string;
  readonly actionName: string;
  readonly sessionId: string;
  readonly riskLevel: ApprovalPostureRiskLevel;
  readonly createdAt: string;
  /** Semantic deadline for the operator decision window; fail-closed after. */
  readonly expiresAt?: string;
  readonly actorContext?: ActorContext;
}

export type HarnessSnapshotMap = {
  'harness-pending': HarnessPendingApprovalRecord[];
};

function isHarnessPendingApprovalRecordEntry(value: unknown): value is HarnessPendingApprovalRecord {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.approvalId === 'string' &&
    typeof record.actionName === 'string' &&
    typeof record.sessionId === 'string' &&
    typeof record.createdAt === 'string' &&
    typeof record.riskLevel === 'string' &&
    Object.prototype.hasOwnProperty.call(RISK_MAX_DURATION_MINUTES, record.riskLevel)
  );
}

export class UnifiedApprovalHarnessService {
  private readonly lifecycleBus: SystemLifecycleBus;
  private readonly grantStore: IGrantVaultStore;
  private readonly queueService: OrderedApprovalQueueService;
  private readonly leaseService: ApprovalLeaseService;
  private readonly coordinator: ApprovalCoordinator;
  private readonly trustLedger?: TrustLedgerService;
  private readonly receipts = new Map<string, ApprovalReceipt>();
  private readonly pendingApprovals = new Map<string, HarnessPendingApprovalRecord>();
  private stateStore: ApprovalSnapshotStore<HarnessSnapshotMap> | null = null;

  constructor(options: UnifiedApprovalHarnessOptions = {}) {
    this.lifecycleBus = options.lifecycleBus ?? getSystemLifecycleBus();
    this.grantStore = options.grantStore ?? GrantVaultSqliteStore.getDefaultStore();
    this.queueService = options.queueService ?? new OrderedApprovalQueueService({ grantStore: this.grantStore });
    this.leaseService =
      options.leaseService ??
      new ApprovalLeaseService({ logApprovalLeaseEvent: () => {} }, { highRiskAllowed: true });
    this.coordinator =
      options.coordinator ??
      new ApprovalCoordinator({
        findPendingApproval: () => null,
        approve: async () => {},
        reject: async () => {},
        listRuns: () => [],
      });
    this.trustLedger = options.trustLedger ?? TrustLedgerService.getDefaultService();
  }

  public getGrantStore(): IGrantVaultStore {
    return this.grantStore;
  }

  public getQueueService(): OrderedApprovalQueueService {
    return this.queueService;
  }

  public getLeaseService(): ApprovalLeaseService {
    return this.leaseService;
  }

  public getCoordinator(): ApprovalCoordinator {
    return this.coordinator;
  }

  public getLifecycleBus(): SystemLifecycleBus {
    return this.lifecycleBus;
  }

  public attachStateStore(store: ApprovalSnapshotStore<HarnessSnapshotMap>): void {
    this.stateStore = store;

    const persistedPending = store.loadSnapshot('harness-pending');
    for (const record of Array.isArray(persistedPending) ? persistedPending : []) {
      if (isHarnessPendingApprovalRecordEntry(record)) {
        // Legacy records persisted before the TTL semantic gain their
        // deadline on load; records already past the window load as expired.
        this.pendingApprovals.set(record.approvalId, {
          ...record,
          expiresAt: record.expiresAt ?? this.computePendingExpiresAt(record.createdAt, record.riskLevel),
        });
      }
    }
  }

  private persistPendingApprovals(): void {
    this.stateStore?.saveSnapshot('harness-pending', Array.from(this.pendingApprovals.values()));
  }

  public getTrustLedger(): TrustLedgerService | undefined {
    return this.trustLedger;
  }

  public concedeGrant(grantInput: {
    readonly namespace: string;
    readonly scope: GrantScope;
    readonly grantedBy: string;
    readonly durationMinutes?: number;
    readonly sessionId?: string;
    readonly riskLevel?: ApprovalPostureRiskLevel;
  }): UnifiedStandingGrant {
    const risk = grantInput.riskLevel ?? 'medium';
    this.assertScopeAllowedByPosture(risk, grantInput.scope, grantInput.durationMinutes);

    const now = new Date();
    let expiresAt: string | undefined;

    if (grantInput.scope === 'duration') {
      const minutes = grantInput.durationMinutes ?? RISK_MAX_DURATION_MINUTES[risk];
      expiresAt = new Date(now.getTime() + minutes * 60 * 1000).toISOString();
    }

    const grantId = `grant-${randomUUID()}`;
    const namespace = String(grantInput.namespace).trim().toLowerCase();
    const grantedAt = now.toISOString();

    this.grantStore.saveGrant({
      grantId,
      namespace,
      actionName: namespace,
      scope: grantInput.scope,
      choice: 'allow',
      grantedAt,
      grantedBy: grantInput.grantedBy,
      expiresAt: expiresAt ?? null,
      sessionId: grantInput.sessionId ?? null,
      riskTier: risk,
    });

    const grant: UnifiedStandingGrant = {
      grantId,
      namespace,
      scope: grantInput.scope,
      grantedAt,
      grantedBy: grantInput.grantedBy,
      expiresAt,
      sessionId: grantInput.sessionId,
    };

    this.lifecycleBus.publish('grant:conceded', {
      grantId: grant.grantId,
      namespace: grant.namespace,
      scope: grant.scope,
      grantedBy: grant.grantedBy,
    });

    return grant;
  }

  public revokeNamespace(prefix: string): number {
    const activeGrants = this.listActiveGrants();
    const matchingGrants = activeGrants.filter((grant) => matchesRevokePrefix(prefix, grant.namespace));
    const reason = `Revoked by namespace cascade prefix "${prefix}"`;
    const cascadeResult = this.grantStore.revokeNamespace(prefix, reason);

    for (const grant of matchingGrants) {
      this.lifecycleBus.publish('grant:revoked', {
        grantId: grant.grantId,
        namespace: grant.namespace,
        reason,
      });
    }

    return cascadeResult.totalRevoked;
  }

  public listActiveGrants(): readonly UnifiedStandingGrant[] {
    const nowIso = new Date().toISOString();
    const records = this.grantStore.listActiveGrants({ nowIso });
    return records.map((record) => ({
      grantId: record.grantId,
      namespace: record.namespace,
      scope: record.scope,
      grantedAt: record.grantedAt,
      grantedBy: record.grantedBy,
      expiresAt: record.expiresAt ?? undefined,
      sessionId: record.sessionId ?? undefined,
    }));
  }

  public findActiveGrant(actionName: string, sessionId?: string): UnifiedStandingGrant | null {
    for (const grant of this.listActiveGrants()) {
      if (grant.scope === 'session' && grant.sessionId && sessionId && grant.sessionId !== sessionId) {
        continue;
      }
      if (matchesNamespacePattern(grant.namespace, actionName)) {
        return grant;
      }
    }
    return null;
  }

  public evaluateAutoApproval(input: EvaluateApprovalInput): EvaluateApprovalResult {
    const risk = input.riskLevel ?? 'medium';

    if (risk === 'critical') {
      return {
        autoApproved: false,
        reason: 'Auto-approval is prohibited for critical risk actions.',
      };
    }

    const grant = this.findActiveGrant(input.actionName, input.sessionId);
    if (grant) {
      const nowIso = new Date().toISOString();
      const receipt: ApprovalReceipt = {
        receiptId: `receipt-auto-${randomUUID()}`,
        approvalId: `appr-auto-${randomUUID()}`,
        target: input.actionName,
        choice: 'allow',
        scope: grant.scope,
        resolvedBy: `standing_grant:${grant.grantId}`,
        resolvedAt: nowIso,
        expiresAt: grant.expiresAt,
        reason: `Auto-approved by standing grant on namespace "${grant.namespace}".`,
        actorContext: input.actorContext,
        grantId: grant.grantId,
      };

      this.receipts.set(receipt.approvalId, receipt);
      emitApprovalReceipt(receipt);

      return {
        autoApproved: true,
        receipt,
        activeGrant: grant,
        reason: receipt.reason,
      };
    }

    if (this.trustLedger) {
      const postureProfileId =
        input.actorContext?.sessionProfile ||
        ((input as unknown as { profileId?: string }).profileId);
      const trustEval = this.trustLedger.evaluateTrust({
        entityId: input.actionName,
        riskLevel: risk,
        postureProfileId,
      });

      if (trustEval.eligible) {
        const nowIso = new Date().toISOString();
        const receipt: ApprovalReceipt = {
          receiptId: `receipt-auto-${randomUUID()}`,
          approvalId: `appr-auto-${randomUUID()}`,
          target: input.actionName,
          choice: 'allow',
          scope: 'once',
          resolvedBy: `trust_ledger:${trustEval.effectiveTier}`,
          resolvedAt: nowIso,
          reason: trustEval.reason,
          actorContext: input.actorContext,
        };

        this.receipts.set(receipt.approvalId, receipt);
        emitApprovalReceipt(receipt);

        return {
          autoApproved: true,
          receipt,
          reason: receipt.reason,
        };
      }
    }

    return { autoApproved: false };
  }

  public decide(input: EvaluateApprovalInput): EvaluateApprovalResult {
    return this.evaluateAutoApproval(input);
  }

  public registerPendingApproval(params: {
    readonly approvalId: string;
    readonly actionName: string;
    readonly sessionId: string;
    readonly riskLevel?: ApprovalPostureRiskLevel;
    readonly actorContext?: ActorContext;
  }): void {
    // Opportunistic sweep keeps the pending window honest: every new pending
    // first retires overdue ones (fail-closed) without needing a scheduler.
    this.expireOverduePendingApprovals();
    const riskLevel = params.riskLevel ?? 'medium';
    const createdAt = new Date().toISOString();
    this.pendingApprovals.set(params.approvalId, {
      approvalId: params.approvalId,
      actionName: params.actionName,
      sessionId: params.sessionId,
      riskLevel,
      createdAt,
      expiresAt: this.computePendingExpiresAt(createdAt, riskLevel),
      actorContext: params.actorContext,
    });
    this.persistPendingApprovals();
  }

  /**
   * Read-only lookup of a pending decision window. Consent challenges use
   * this to fail closed on unknown ids before advancing.
   */
  public getPendingApproval(approvalId: string): HarnessPendingApprovalRecord | null {
    return this.pendingApprovals.get(approvalId) ?? null;
  }

  /**
   * Fail-closed sweeper for the pending decision window. Records past their
   * expiresAt receive a deny receipt, publish `approval:expired` on the
   * lifecycle bus, and are removed. Returns the expired approval ids.
   */
  public expireOverduePendingApprovals(now: Date = new Date()): readonly string[] {
    const nowIso = now.toISOString();
    const expiredIds: string[] = [];
    for (const record of Array.from(this.pendingApprovals.values())) {
      if (!record.expiresAt || record.expiresAt > nowIso) {
        continue;
      }
      this.finalizeExpiredPending(record.approvalId, record, record.actorContext);
      expiredIds.push(record.approvalId);
    }
    return expiredIds;
  }

  private computePendingExpiresAt(createdAtIso: string, riskLevel: ApprovalPostureRiskLevel): string {
    return new Date(
      Date.parse(createdAtIso) + PENDING_APPROVAL_TTL_MINUTES[riskLevel] * 60 * 1000,
    ).toISOString();
  }

  private finalizeExpiredPending(
    approvalId: string,
    record: HarnessPendingApprovalRecord,
    actorContext?: ActorContext,
  ): {
    readonly resolved: boolean;
    readonly receipt: ApprovalReceipt;
    readonly status: 'denied';
    readonly reason: string;
  } {
    const reason = `Approval window expired at ${record.expiresAt}; fail-closed.`;
    const receipt = this.recordDecisionReceipt({
      approvalId,
      actionName: record.actionName,
      choice: 'deny',
      scope: 'once',
      resolvedBy: 'ttl_expiry',
      reason,
      actorContext,
    });
    this.pendingApprovals.delete(approvalId);
    this.persistPendingApprovals();
    this.lifecycleBus.publish('approval:expired', {
      approvalId,
      actionName: record.actionName,
    });
    return { resolved: true, receipt, status: 'denied', reason };
  }

  public getReceipt(approvalId: string): ApprovalReceipt | undefined {
    const r = this.receipts.get(approvalId);
    if (r) {
      return r;
    }
    const legacy = this.queueService.getReceipt(approvalId);
    if (legacy) {
      const mapped = this.legacyChoiceToUnified(legacy.choice);
      const unified: ApprovalReceipt = {
        receiptId: legacy.receiptId,
        approvalId: legacy.approvalId,
        target: legacy.actionName,
        choice: mapped.choice,
        scope: mapped.scope,
        resolvedBy: legacy.resolvedBy,
        resolvedAt: legacy.resolvedAt,
        reason: legacy.reason ?? undefined,
        grantId: legacy.standingGrantId ?? legacy.grantId ?? null,
      };
      this.receipts.set(approvalId, unified);
      return unified;
    }
    return undefined;
  }

  public listReceipts(): readonly ApprovalReceipt[] {
    return Array.from(this.receipts.values());
  }

  public recordDecisionReceipt(params: {
    readonly approvalId: string;
    readonly actionName: string;
    readonly choice: ApprovalChoice;
    readonly scope: GrantScope;
    readonly durationMinutes?: number;
    readonly resolvedBy: string;
    readonly reason?: string;
    readonly actorContext?: ActorContext;
    readonly grantId?: string | null;
  }): ApprovalReceipt {
    const nowIso = new Date().toISOString();
    let expiresAt: string | undefined;

    if (params.scope === 'duration' && params.durationMinutes) {
      expiresAt = new Date(Date.now() + params.durationMinutes * 60 * 1000).toISOString();
    }

    const receipt: ApprovalReceipt = {
      receiptId: `receipt-${randomUUID()}`,
      approvalId: params.approvalId,
      target: params.actionName,
      choice: params.choice,
      scope: params.scope,
      durationMinutes: params.durationMinutes,
      resolvedBy: params.resolvedBy,
      resolvedAt: nowIso,
      expiresAt,
      reason: params.reason,
      actorContext: params.actorContext,
      grantId: params.grantId ?? null,
    };

    this.receipts.set(params.approvalId, receipt);
    // Single decision choke point: every path (operator advance, permission
    // approve/reject, auto-approval, TTL expiry) lands here, so surfaces and
    // bridges can retire pending cards from one lifecycle event.
    this.lifecycleBus.publish('approval:decided', {
      approvalId: receipt.approvalId,
      actionName: receipt.target,
      choice: receipt.choice,
    });
    emitApprovalReceipt(receipt);
    if (this.trustLedger) {
      try {
        this.trustLedger.recordReceipt(receipt);
      } catch (error: unknown) {
        logger.warn('[UnifiedApprovalHarness] Failed to record receipt in trust ledger:', error);
      }
    }
    return receipt;
  }

  public advanceApproval(input: AdvanceUnifiedApprovalInput): {
    readonly resolved: boolean;
    readonly receipt?: ApprovalReceipt;
    readonly status: 'approved' | 'denied' | 'pending';
    readonly reason?: string;
  } {
    const pending = this.pendingApprovals.get(input.approvalId);
    const actionName = pending?.actionName ?? 'action:unknown';
    const risk = pending?.riskLevel ?? 'medium';

    // Fail-closed: an expired decision window denies regardless of the
    // incoming choice — a late click on a stale card must never approve.
    if (pending?.expiresAt && pending.expiresAt <= new Date().toISOString()) {
      return this.finalizeExpiredPending(input.approvalId, pending, input.actorContext);
    }

    let resolvedChoice: ApprovalChoice = input.choice;
    let resolvedScope: GrantScope = input.scope ?? 'once';
    let resolvedDurationMinutes: number | undefined = input.durationMinutes;
    let resolvedReason: string | undefined = input.reason;

    if (input.choice === 'other') {
      const parsed = this.parseOtherChoice(input.freeformText || '', risk);
      if (!parsed.resolved) {
        return {
          resolved: false,
          status: 'pending',
          reason: parsed.reason ?? 'Clarification required for other escape choice.',
        };
      }
      resolvedChoice = parsed.choice;
      resolvedScope = parsed.scope;
      resolvedDurationMinutes = parsed.durationMinutes;
      resolvedReason = parsed.reason ?? input.reason;
    }

    if (resolvedChoice === 'allow') {
      this.assertScopeAllowedByPosture(risk, resolvedScope, resolvedDurationMinutes);
    }

    const resolvedBy = input.actorContext?.actorId ?? 'operator';
    let createdGrantId: string | null = null;

    if (resolvedChoice === 'allow' && (resolvedScope === 'session' || resolvedScope === 'duration' || resolvedScope === 'always')) {
      const createdGrant = this.concedeGrant({
        namespace: actionName,
        scope: resolvedScope,
        durationMinutes: resolvedDurationMinutes,
        sessionId: pending?.sessionId ?? input.actorContext?.sessionProfile,
        grantedBy: resolvedBy,
        riskLevel: risk,
      });
      createdGrantId = createdGrant.grantId;
    }

    const receipt = this.recordDecisionReceipt({
      approvalId: input.approvalId,
      actionName,
      choice: resolvedChoice,
      scope: resolvedScope,
      durationMinutes: resolvedDurationMinutes,
      resolvedBy,
      reason: resolvedReason,
      actorContext: input.actorContext,
      grantId: createdGrantId,
    });

    this.pendingApprovals.delete(input.approvalId);
    this.persistPendingApprovals();

    return {
      resolved: true,
      receipt,
      status: resolvedChoice === 'allow' ? 'approved' : 'denied',
      reason: resolvedReason,
    };
  }

  public parseOtherChoice(rawText: string, riskLevel: ApprovalPostureRiskLevel): ParsedOtherResult {
    const text = String(rawText || '').trim().toLowerCase();
    if (!text) {
      return {
        choice: 'other',
        scope: 'once',
        resolved: false,
        reason: 'Empty input provided for other escape path.',
      };
    }

    const durationMatch = /^(?:approve|allow)\s+for\s+(\d+)\s*(?:m|min|mins|minutes?)$/.exec(text);
    if (durationMatch) {
      const minutes = parseInt(durationMatch[1], 10);
      const cap = RISK_MAX_DURATION_MINUTES[riskLevel];
      if (minutes > cap) {
        return {
          choice: 'other',
          scope: 'once',
          resolved: false,
          reason: `Requested duration ${minutes}m exceeds maximum allowed cap of ${cap}m for risk level "${riskLevel}".`,
        };
      }
      return {
        choice: 'allow',
        scope: 'duration',
        durationMinutes: minutes,
        resolved: true,
      };
    }

    if (/^(?:approve|allow)\s+(?:for\s+)?session$/.test(text)) {
      if (riskLevel === 'critical') {
        return {
          choice: 'other',
          scope: 'once',
          resolved: false,
          reason: 'Session scope is prohibited for critical risk actions.',
        };
      }
      return {
        choice: 'allow',
        scope: 'session',
        resolved: true,
      };
    }

    if (/^(?:approve|allow)\s+(?:for\s+)?always$/.test(text)) {
      if (riskLevel === 'critical' || riskLevel === 'high') {
        return {
          choice: 'other',
          scope: 'once',
          resolved: false,
          reason: `Standing scope "always" is prohibited for risk level "${riskLevel}".`,
        };
      }
      return {
        choice: 'allow',
        scope: 'always',
        resolved: true,
      };
    }

    if (/^(?:approve|allow)\s+(?:for\s+)?once$|^yes$|^allow$|^approve$/.test(text)) {
      return {
        choice: 'allow',
        scope: 'once',
        resolved: true,
      };
    }

    if (/^(?:deny|reject|no|block)$/.test(text)) {
      return {
        choice: 'deny',
        scope: 'once',
        resolved: true,
        reason: text,
      };
    }

    return {
      choice: 'other',
      scope: 'once',
      resolved: false,
      reason: `Ambiguous freeform input "${rawText}"; requires explicit operator clarification.`,
    };
  }

  public parseSurfaceCommand(cmd: SurfaceApprovalCommand, riskLevel: ApprovalPostureRiskLevel = 'medium'): {
    readonly approvalId?: string;
    readonly choice: ApprovalChoice;
    readonly scope: GrantScope;
    readonly durationMinutes?: number;
    readonly resolved: boolean;
    readonly reason?: string;
  } {
    const raw = cmd.rawInput.trim();
    const tokenMatch = /^(?:\/approve|\/appr|approve)\s+([a-zA-Z0-9_-]+)(?:\s+(once|session|always|deny|\d+m?))?$/i.exec(raw);

    if (tokenMatch) {
      const approvalId = tokenMatch[1];
      const opt = (tokenMatch[2] || 'once').toLowerCase();

      if (opt === 'deny') {
        return { approvalId, choice: 'deny', scope: 'once', resolved: true };
      }
      if (opt === 'session') {
        return { approvalId, choice: 'allow', scope: 'session', resolved: true };
      }
      if (opt === 'always') {
        return { approvalId, choice: 'allow', scope: 'always', resolved: true };
      }
      if (opt === 'once') {
        return { approvalId, choice: 'allow', scope: 'once', resolved: true };
      }
      const numMatch = /^(\d+)m?$/.exec(opt);
      if (numMatch) {
        const mins = parseInt(numMatch[1], 10);
        return { approvalId, choice: 'allow', scope: 'duration', durationMinutes: mins, resolved: true };
      }
    }

    if (raw.toLowerCase().startsWith('/deny') || raw.toLowerCase().startsWith('deny')) {
      const parts = raw.split(/\s+/);
      const approvalId = parts[1] || cmd.approvalId;
      return { approvalId, choice: 'deny', scope: 'once', resolved: true, reason: 'Denied by surface command' };
    }

    const otherParsed = this.parseOtherChoice(raw, riskLevel);
    return {
      approvalId: cmd.approvalId,
      choice: otherParsed.choice,
      scope: otherParsed.scope,
      durationMinutes: otherParsed.durationMinutes,
      resolved: otherParsed.resolved,
      reason: otherParsed.reason,
    };
  }

  public adaptQueueEnqueue(
    input: EnqueueApprovalInput,
    riskLevel: ApprovalPostureRiskLevel = 'medium',
  ): OrderedApprovalItem {
    const auto = this.evaluateAutoApproval({
      actionName: input.actionName,
      sessionId: input.sessionId,
      riskLevel,
    });

    if (auto.autoApproved && auto.receipt) {
      return {
        id: auto.receipt.receiptId,
        approvalId: auto.receipt.approvalId,
        sessionId: input.sessionId,
        profileId: input.profileId,
        actionName: input.actionName,
        summary: input.summary,
        riskLevel,
        diffText: input.diffText,
        createdAt: auto.receipt.resolvedAt,
        status: 'auto_approved',
        standingGrantId: auto.activeGrant?.grantId,
      };
    }

    const item = this.queueService.enqueue(input);
    if (item.status === 'auto_approved') {
      const legacyReceipt = this.queueService.getReceipt(item.approvalId);
      if (legacyReceipt) {
        this.receipts.set(item.approvalId, {
          receiptId: legacyReceipt.receiptId,
          approvalId: item.approvalId,
          target: item.actionName,
          choice: 'allow',
          scope: legacyReceipt.choice === 'always' ? 'always' : 'session',
          resolvedBy: legacyReceipt.resolvedBy,
          resolvedAt: legacyReceipt.resolvedAt,
          reason: legacyReceipt.reason ?? undefined,
          grantId: legacyReceipt.standingGrantId ?? legacyReceipt.grantId ?? null,
        });
      }
    } else {
      this.registerPendingApproval({
        approvalId: item.approvalId,
        actionName: item.actionName,
        sessionId: item.sessionId,
        riskLevel,
      });
    }
    return item;
  }

  public adaptQueueAdvance(
    approvalId: string,
    choice: LegacyApprovalChoice,
    resolvedBy = 'operator',
    reason?: string,
  ): ApprovalReceipt {
    const mapped = this.legacyChoiceToUnified(choice);
    const advanceResult = this.advanceApproval({
      approvalId,
      choice: mapped.choice,
      scope: mapped.scope,
      actorContext: {
        actorId: resolvedBy,
        actorType: 'human',
        channel: 'queue_adapter',
      },
      reason,
    });

    this.queueService.advance({
      approvalId,
      choice,
      resolvedBy,
      reason,
    });

    return (
      advanceResult.receipt ?? {
        receiptId: `receipt-${randomUUID()}`,
        approvalId,
        target: 'queue',
        choice: mapped.choice,
        scope: mapped.scope,
        resolvedBy,
        resolvedAt: new Date().toISOString(),
        reason,
        grantId: null,
      }
    );
  }

  public adaptLeaseGrant(params: {
    readonly subjectId: string;
    readonly workspaceId: string;
    readonly toolQualifiedName: string;
    readonly toolFingerprint?: string;
    readonly durationMinutes: number;
    readonly riskClass?: ApprovalLeaseRiskClass;
    readonly allowedOperations?: string[];
    readonly grantReason: string;
    readonly grantSource?: 'user_confirmed' | 'admin_confirmed' | 'test_only';
    readonly auditCorrelationId?: string;
    readonly currentTime?: string;
    /** Optional endpoint scope the operator approved (security audit fix). */
    readonly endpoint?: string;
  }): ApprovalLease {
    const risk = (params.riskClass || 'medium') as ApprovalPostureRiskLevel;
    this.assertScopeAllowedByPosture(risk, 'duration', params.durationMinutes);

    const durationMs = params.durationMinutes * 60 * 1000;
    const correlationId = params.auditCorrelationId || `corr-lease-${randomUUID()}`;

    const lease = this.leaseService.grantLease({
      subjectId: params.subjectId,
      workspaceId: params.workspaceId,
      toolQualifiedName: params.toolQualifiedName,
      toolFingerprint: params.toolFingerprint || `fp-${params.toolQualifiedName}`,
      riskClass: params.riskClass || 'medium',
      allowedOperations: params.allowedOperations || ['execute'],
      durationMs,
      grantReason: params.grantReason,
      grantSource: params.grantSource || 'user_confirmed',
      auditCorrelationId: correlationId,
      currentTime: params.currentTime,
      ...(params.endpoint !== undefined ? { endpoint: params.endpoint } : {}),
    });

    this.concedeGrant({
      namespace: params.toolQualifiedName,
      scope: 'duration',
      durationMinutes: params.durationMinutes,
      grantedBy: params.subjectId,
      riskLevel: risk,
    });

    return lease;
  }

  public adaptLeaseEvaluate(query: ApprovalLeaseQuery): ApprovalLeaseEvaluation {
    return this.leaseService.evaluateLease(query);
  }

  public adaptLeaseRevoke(leaseId: string, reason: string): void {
    this.leaseService.revokeLease(leaseId, reason);
  }

  public adaptCoordinatorRegister(input: PendingApprovalRegistrationInput): PendingApprovalRegistration {
    const registration = this.coordinator.registerPendingApproval(input);
    this.registerPendingApproval({
      approvalId: input.ref,
      actionName: input.title || input.ref,
      sessionId: input.sessionId,
      riskLevel: (input.risk as ApprovalPostureRiskLevel) || 'medium',
    });
    return registration;
  }

  public async adaptCoordinatorApprove(
    ref: string,
    options?: {
      choice?: ApprovalChoice;
      scope?: GrantScope;
      surface?: string;
      sessionId?: string;
      resolvedBy?: string;
      reason?: string;
    },
  ): Promise<unknown> {
    const choice = options?.choice || 'allow';
    const scope = options?.scope || 'once';
    const resolvedBy = options?.resolvedBy || 'operator';

    const result = await this.coordinator.getGatewayPort().approve(ref, {
      choice: scope === 'always' ? 'always' : scope === 'session' ? 'session' : 'once',
      surface: options?.surface,
      sessionId: options?.sessionId,
    });

    this.recordDecisionReceipt({
      approvalId: ref,
      actionName: ref,
      choice,
      scope,
      resolvedBy,
      reason: options?.reason,
    });

    return result;
  }

  public async adaptCoordinatorReject(
    ref: string,
    options?: { reason?: string; resolvedBy?: string },
  ): Promise<unknown> {
    const resolvedBy = options?.resolvedBy || 'operator';
    const result = await this.coordinator.getGatewayPort().reject(ref, {
      reason: options?.reason,
    });

    this.recordDecisionReceipt({
      approvalId: ref,
      actionName: ref,
      choice: 'deny',
      scope: 'once',
      resolvedBy,
      reason: options?.reason,
    });

    return result;
  }

  public adaptCoordinatorDismissals(refs: string[]): ApprovalPresenterDismissal[] {
    return this.coordinator.collectPresenterDismissals(refs);
  }

  public consultSkillAutoApproval(input: {
    readonly skillId: string;
    readonly riskLevel?: ApprovalPostureRiskLevel;
    readonly policy: { readonly approved: boolean; readonly reason: string };
  }): { readonly autoApproved: boolean; readonly reason: string; readonly receipt?: ApprovalReceipt } {
    const risk = input.riskLevel ?? 'medium';
    if (risk === 'critical') {
      return { autoApproved: false, reason: 'Skill auto-approval prohibited for critical risk.' };
    }
    return this.resolveConsultDecision({
      actionName: `skill:install:${input.skillId}`,
      resolvedBy: 'skill_auto_approval_policy',
      risk,
      policy: input.policy,
    });
  }

  public consultTrustedOperator(input: {
    readonly actionName: string;
    readonly riskLevel?: ApprovalPostureRiskLevel;
    readonly policy: { readonly approved: boolean; readonly reason: string };
    readonly veto?: boolean;
  }): { readonly autoApproved: boolean; readonly reason: string; readonly receipt?: ApprovalReceipt } {
    const risk = input.riskLevel ?? 'medium';
    if (risk === 'critical') {
      return { autoApproved: false, reason: 'Trusted Operator mode never auto-approves critical actions.' };
    }
    return this.resolveConsultDecision({
      actionName: input.actionName,
      resolvedBy: 'trusted_operator_policy',
      risk,
      policy: input.policy,
      veto: input.veto,
    });
  }

  public consultWorkspaceTaskMandate(input: {
    readonly workspaceId: string;
    readonly operation: string;
    readonly policy: { readonly approved: boolean; readonly reason: string };
  }): { readonly autoApproved: boolean; readonly reason: string; readonly receipt?: ApprovalReceipt } {
    return this.resolveConsultDecision({
      actionName: `workspace:${input.workspaceId}:${input.operation}`,
      resolvedBy: 'workspace_task_mandate',
      risk: 'medium',
      policy: input.policy,
      skipGrantLookup: true,
    });
  }

  /**
   * Registers a delegation-of-mandate card on the ordered approval queue
   * spine when a delegated agent requests a capability outside its
   * attenuated subset. Coalesced per child agent and session: a repeated
   * out-of-subset request reuses the live pending card instead of stacking
   * duplicates. Returns the pending approval id the operator resolves.
   */
  public registerDelegationMandateCard(input: {
    readonly childAgentId: string;
    readonly parentAgentId: string | null;
    readonly requestedCapability: string;
    readonly reason: string;
    readonly sessionId?: string | null;
  }): { readonly approvalId: string; readonly duplicate: boolean } {
    const actionName = `delegation:mandate:${input.childAgentId}`;
    const sessionId = input.sessionId?.trim() || `delegation:${input.childAgentId}`;
    const nowIso = new Date().toISOString();
    for (const record of this.pendingApprovals.values()) {
      const live = !record.expiresAt || record.expiresAt > nowIso;
      if (live && record.actionName === actionName && record.sessionId === sessionId) {
        return { approvalId: record.approvalId, duplicate: true };
      }
    }
    const item = this.adaptQueueEnqueue(
      {
        sessionId,
        actionName,
        summary: `Agent "${input.childAgentId}" requested capability "${input.requestedCapability}" beyond its delegated mandate${input.parentAgentId ? ` from parent "${input.parentAgentId}"` : ''}. ${input.reason}`,
        riskLevel: 'high',
      },
      'high',
    );
    return { approvalId: item.approvalId, duplicate: item.status === 'auto_approved' };
  }

  /**
   * Tag-based consult for mandate delegation: validates strict attenuation
   * between the parent and child workspace limits and applies the CORRECTION D
   * invariant — the invariolate capability classes (unrestricted shell,
   * external network, credentials, permanent deletion) always require an
   * operator confirmation card, and a clean delegation history never waives
   * it. Only an attenuated, non-invariolate delegation can auto-activate.
   */
  public consultMandateDelegation(input: {
    readonly capabilityTags: readonly string[];
    readonly parentMandateLimits: MandateWorkspaceLimits;
    readonly childMandateLimits: MandateWorkspaceLimits;
    readonly cleanHistory: boolean;
  }): MandateDelegationConsultResult {
    const attenuation = isAttenuatedMandateScope(input.parentMandateLimits, input.childMandateLimits);
    if (!attenuation.attenuated) {
      return {
        autoApproved: false,
        status: 'attenuation_violation',
        cardRequired: false,
        reason: `Delegated mandate amplifies the parent scope (fail-closed): ${attenuation.violations.join('; ')}.`,
        invariolateTags: [],
      };
    }

    const invariolateTags = input.capabilityTags.filter((tag) =>
      INVARIOLABLE_MANDATE_CAPABILITY_TAGS.includes(tag),
    );
    if (invariolateTags.length > 0) {
      return {
        autoApproved: false,
        status: 'approval_required',
        cardRequired: true,
        reason: `Delegation carries invariolate capability class(es) ${invariolateTags.join(', ')}: a clean history never waives the operator confirmation card.`,
        invariolateTags,
      };
    }

    return {
      autoApproved: true,
      status: 'active',
      cardRequired: false,
      reason: 'Delegated mandate strictly attenuates the parent scope and carries no invariolate capability class.',
      invariolateTags: [],
    };
  }

  public consultDeviceCapability(input: {
    readonly nodeId: string;
    readonly capabilityId: string;
    readonly riskLevel?: ApprovalPostureRiskLevel;
    readonly policy: { readonly approved: boolean; readonly reason: string };
  }): { readonly autoApproved: boolean; readonly reason: string; readonly receipt?: ApprovalReceipt } {
    const risk = input.riskLevel ?? 'medium';
    if (risk === 'critical') {
      return { autoApproved: false, reason: 'Device capability auto-approval prohibited for critical risk.' };
    }
    return this.resolveConsultDecision({
      actionName: `node:${input.nodeId}:${input.capabilityId}`,
      resolvedBy: `device_policy:${input.nodeId}`,
      risk,
      policy: input.policy,
    });
  }

  private resolveConsultDecision(input: {
    readonly actionName: string;
    readonly resolvedBy: string;
    readonly risk: ApprovalPostureRiskLevel;
    readonly policy: { readonly approved: boolean; readonly reason: string };
    readonly veto?: boolean;
    readonly skipGrantLookup?: boolean;
  }): { readonly autoApproved: boolean; readonly reason: string; readonly receipt?: ApprovalReceipt } {
    if (input.veto) {
      return { autoApproved: false, reason: input.policy.reason };
    }
    if (input.policy.approved) {
      const receipt = this.recordDecisionReceipt({
        approvalId: `consult-${randomUUID()}`,
        actionName: input.actionName,
        choice: 'allow',
        scope: 'once',
        resolvedBy: input.resolvedBy,
        reason: input.policy.reason,
      });
      return { autoApproved: true, reason: input.policy.reason, receipt };
    }
    if (input.skipGrantLookup) {
      return { autoApproved: false, reason: input.policy.reason };
    }
    const grant = this.evaluateAutoApproval({
      actionName: input.actionName,
      sessionId: 'system',
      riskLevel: input.risk,
    });
    if (grant.autoApproved && grant.receipt) {
      return { autoApproved: true, reason: grant.reason ?? input.policy.reason, receipt: grant.receipt };
    }
    return { autoApproved: false, reason: input.policy.reason };
  }

  private legacyChoiceToUnified(legacy: LegacyApprovalChoice): {
    readonly choice: ApprovalChoice;
    readonly scope: GrantScope;
  } {
    if (legacy === 'deny') {
      return { choice: 'deny', scope: 'once' };
    }
    if (legacy === 'session') {
      return { choice: 'allow', scope: 'session' };
    }
    if (legacy === 'always') {
      return { choice: 'allow', scope: 'always' };
    }
    return { choice: 'allow', scope: 'once' };
  }

  private assertScopeAllowedByPosture(
    risk: ApprovalPostureRiskLevel,
    scope: GrantScope,
    durationMinutes?: number,
  ): void {
    if (risk === 'critical') {
      if (scope !== 'once') {
        throw new Error('Standing grants and duration leases are prohibited for risk level "critical".');
      }
      return;
    }

    if (risk === 'high' && scope === 'always') {
      throw new Error('Standing grants with scope "always" are prohibited for risk level "high".');
    }

    if (scope === 'duration') {
      const cap = RISK_MAX_DURATION_MINUTES[risk];
      const minutes = durationMinutes ?? cap;
      if (minutes > cap) {
        throw new Error(
          `Requested duration ${minutes}m exceeds maximum allowed ${cap}m for risk level "${risk}".`,
        );
      }
    }
  }
}

let defaultUnifiedApprovalHarness: UnifiedApprovalHarnessService | null = null;

export function getUnifiedApprovalHarness(): UnifiedApprovalHarnessService {
  if (!defaultUnifiedApprovalHarness) {
    defaultUnifiedApprovalHarness = new UnifiedApprovalHarnessService();
  }
  return defaultUnifiedApprovalHarness;
}

export function resetUnifiedApprovalHarness(): void {
  if (process.env.NODE_ENV === 'test') {
    GrantVaultSqliteStore.clearForTests();
  }
  defaultUnifiedApprovalHarness = null;
}
