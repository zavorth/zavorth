/**
 * Cross-surface approval resolution for the central channel runtime.
 *
 * Owns the approval decision ladder — policy-free fast path, attached
 * decision spine, unified-harness auto approval, trusted-operator consult —
 * plus the per-profile registry of pending approvals that other surfaces
 * resolve later. Every decision is mirrored onto the channel delivery
 * ledger.
 */

import {
  getUnifiedApprovalHarness,
  type UnifiedApprovalHarnessService,
} from '../../../../domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { surfaceChoiceToUnified } from '../../../../domain/governance/infrastructure/approvals/SurfaceDecisionContract.js';
import { defaultChannelDeliveryLedgerService } from '../../application/ledger/ChannelDeliveryLedgerService.js';
import type { ActorRegistryService } from '../../../../application/actors/ActorRegistryService.js';
import type {
  ApprovalResolutionResult,
  CanonicalApprovalIntent,
} from './CentralChannelRuntimeContract.js';
import { isOwnerRole } from '../../../governance/domain/actors/OwnerAuthority.js';

/** Decision-spine port resolved lazily so `attachDecisionSpine` keeps working. */
export interface CentralDecisionSpinePort {
  resolveApproval(intent: CanonicalApprovalIntent): Promise<{ approved: boolean; reason: string }>;
}

export class CentralChannelApprovalResolver {
  private readonly pendingApprovalsByProfile = new Map<string, Map<string, CanonicalApprovalIntent>>();

  constructor(
    private readonly deps: {
      getDecisionSpine: () => CentralDecisionSpinePort | null;
      harness?: Pick<
        UnifiedApprovalHarnessService,
        'evaluateAutoApproval' | 'consultTrustedOperator' | 'recordDecisionReceipt'
      > | null;
      actorRegistry?: ActorRegistryService | null;
    },
  ) {}

  public async resolveApproval(intent: CanonicalApprovalIntent): Promise<ApprovalResolutionResult> {
    const timestamp = new Date().toISOString();
    const profileId = intent.profileId ? String(intent.profileId).trim().toLowerCase() : 'default';

    if (!intent.requiresApproval) {
      return {
        approved: true,
        reason: 'Approval not required by policy.',
        resolvedAt: timestamp,
      };
    }

    const decisionSpine = this.deps.getDecisionSpine();
    if (decisionSpine) {
      const decision = await decisionSpine.resolveApproval(intent);
      defaultChannelDeliveryLedgerService.record({
        id: intent.intentId,
        messageId: intent.intentId,
        channel: intent.requestedBy.surface || 'central',
        profileId,
        target: intent.requestedBy.channelUserId || intent.requestedBy.actorId,
        status: decision.approved ? 'sent' : 'failed',
        reason: decision.reason,
        transport: 'local-outbox',
        confirmedDelivery: decision.approved,
        timestamp,
      });
      return {
        approved: decision.approved,
        reason: decision.reason,
        resolvedAt: timestamp,
      };
    }

    const harness = this.deps.harness ?? getUnifiedApprovalHarness();
    const candidateActions = [
      intent.actionName,
      `channel:${intent.requestedBy.surface || 'central'}:${intent.actionName}`,
    ];
    const mappedRisk =
      intent.riskLevel >= 5
        ? ('critical' as const)
        : intent.riskLevel >= 4
          ? ('high' as const)
          : intent.riskLevel >= 3
            ? ('medium' as const)
            : ('low' as const);

    let auto: { autoApproved: boolean; reason?: string; receipt?: { resolvedBy?: string } } = {
      autoApproved: false,
      reason: '',
    };
    for (const act of candidateActions) {
      const res = harness.evaluateAutoApproval({
        actionName: act,
        sessionId: intent.profileId || undefined,
        actorContext: {
          actorId: intent.requestedBy.actorId,
          actorType: 'human',
          channel: intent.requestedBy.surface || 'central',
        },
        riskLevel: mappedRisk,
      });
      if (res.autoApproved) {
        auto = res;
        break;
      }
    }
    if (auto.autoApproved) {
      defaultChannelDeliveryLedgerService.record({
        id: intent.intentId,
        messageId: intent.intentId,
        channel: intent.requestedBy.surface || 'central',
        profileId,
        target: intent.requestedBy.channelUserId || intent.requestedBy.actorId,
        status: 'sent',
        reason: auto.reason || 'Auto-approved by unified approval harness',
        transport: 'local-outbox',
        confirmedDelivery: true,
        timestamp,
      });
      return {
        approved: true,
        reason: auto.reason || 'Auto-approved by unified approval harness',
        resolvedBy: auto.receipt?.resolvedBy || 'unified-harness',
        resolvedAt: timestamp,
      };
    }

    if (this.deps.actorRegistry) {
      const actor =
        this.deps.actorRegistry.getActorByPlatformRef(intent.requestedBy.surface, intent.requestedBy.channelUserId) ||
        this.deps.actorRegistry.getActorById(intent.requestedBy.actorId);
      if (actor && isOwnerRole(actor.role, 'actor')) {
        const consult = harness.consultTrustedOperator({
          policy: {
            approved: intent.riskLevel < 5,
            reason: intent.riskLevel < 5 ? `Auto-approved for owner: ${actor.displayName}` : 'Critical risk blocked for auto-approval',
          },
          actionName: intent.actionName,
          riskLevel: mappedRisk,
        });
        if (consult.autoApproved) {
          defaultChannelDeliveryLedgerService.record({
            id: intent.intentId,
            messageId: intent.intentId,
            channel: intent.requestedBy.surface || 'central',
            profileId,
            target: intent.requestedBy.channelUserId || intent.requestedBy.actorId,
            status: 'sent',
            reason: consult.reason || `Auto-approved for owner (${actor.displayName})`,
            transport: 'local-outbox',
            confirmedDelivery: true,
            timestamp,
          });
          return {
            approved: true,
            reason: consult.reason || `Auto-approved for owner: ${actor.displayName}`,
            resolvedBy: actor.actorId,
            resolvedAt: timestamp,
          };
        }
      }
    }

    // Register canonical pending approval across surfaces with ledger entry partitioned by profile
    this.getProfileApprovalMap(profileId).set(intent.intentId, intent);
    defaultChannelDeliveryLedgerService.record({
      id: intent.intentId,
      messageId: intent.intentId,
      channel: intent.requestedBy.surface || 'central',
      profileId,
      target: intent.requestedBy.channelUserId || intent.requestedBy.actorId,
      status: 'pending',
      reason: `Approval pending across surfaces: ${intent.actionName} (risk level ${intent.riskLevel})`,
      transport: 'local-outbox',
      confirmedDelivery: false,
      timestamp,
      payload: {
        intentId: intent.intentId,
        profileId,
        actionName: intent.actionName,
        summary: intent.summary,
        requestedBy: intent.requestedBy,
        riskLevel: intent.riskLevel,
      },
    });

    return {
      approved: false,
      reason: `Approval pending across surfaces: ${intent.actionName} (risk level ${intent.riskLevel})`,
      resolvedAt: timestamp,
    };
  }

  public getPendingApprovals(profileId?: string): readonly CanonicalApprovalIntent[] {
    if (profileId !== undefined) {
      const normalized = String(profileId || 'default').trim().toLowerCase();
      const map = this.pendingApprovalsByProfile.get(normalized);
      return map ? Array.from(map.values()) : [];
    }
    const all: CanonicalApprovalIntent[] = [];
    for (const map of this.pendingApprovalsByProfile.values()) {
      all.push(...map.values());
    }
    return all;
  }

  public async resolvePendingApproval(
    intentId: string,
    decision: { approved: boolean; resolvedBy?: string | null; reason?: string | null },
    profileId?: string,
  ): Promise<ApprovalResolutionResult | null> {
    let targetMap: Map<string, CanonicalApprovalIntent> | null = null;
    let intent: CanonicalApprovalIntent | null = null;

    if (profileId !== undefined) {
      const normalized = String(profileId || 'default').trim().toLowerCase();
      const map = this.pendingApprovalsByProfile.get(normalized);
      if (map && map.has(intentId)) {
        targetMap = map;
        intent = map.get(intentId) || null;
      }
    } else {
      for (const map of this.pendingApprovalsByProfile.values()) {
        if (map.has(intentId)) {
          targetMap = map;
          intent = map.get(intentId) || null;
          break;
        }
      }
    }

    if (!intent || !targetMap) {
      return null;
    }
    targetMap.delete(intentId);

    const timestamp = new Date().toISOString();
    const resolvedReason =
      decision.reason || (decision.approved ? 'Approved cross-surface' : 'Denied cross-surface');

    const harness = this.deps.harness ?? getUnifiedApprovalHarness();
    const unified = surfaceChoiceToUnified(decision.approved ? 'once' : 'deny');
    harness.recordDecisionReceipt({
      approvalId: intentId,
      actionName: `channel:${intent.requestedBy.surface || 'central'}:${intent.actionName}`,
      choice: unified.choice,
      scope: unified.scope,
      resolvedBy: decision.resolvedBy || 'cross-surface-operator',
      reason: resolvedReason,
    });

    defaultChannelDeliveryLedgerService.updateStatus(intentId, decision.approved ? 'sent' : 'failed', {
      reason: resolvedReason,
      confirmedDelivery: decision.approved,
    });

    return {
      approved: decision.approved,
      reason: resolvedReason,
      resolvedBy: decision.resolvedBy || 'cross-surface-operator',
      resolvedAt: timestamp,
    };
  }

  private getProfileApprovalMap(profileId?: string | null): Map<string, CanonicalApprovalIntent> {
    const normalized = String(profileId || 'default').trim().toLowerCase();
    let map = this.pendingApprovalsByProfile.get(normalized);
    if (!map) {
      map = new Map<string, CanonicalApprovalIntent>();
      this.pendingApprovalsByProfile.set(normalized, map);
    }
    return map;
  }
}
