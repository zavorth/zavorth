import type { ActorIdentity } from '../ActorIdentity.js';
import type { CapabilityBundle } from '../CapabilityBundle.js';
import type { AccessPolicyDecision } from '../AccessPolicyDecision.js';
import { isOwnerRole } from '../OwnerAuthority.js';

export interface EvaluateAccessInput {
  readonly actor: ActorIdentity;
  readonly bundle: CapabilityBundle | null;
  readonly action: string;
  readonly isBlocked?: boolean;
  readonly currentTimeIso?: string;
}

export class AccessDecisionPolicy {
  public static evaluate(input: EvaluateAccessInput): AccessPolicyDecision {
    const timestamp = input.currentTimeIso || new Date().toISOString();
    const action = String(input.action || '').trim().toLowerCase();

    if (input.isBlocked || input.actor.status === 'blocked') {
      return {
        decision: 'deny',
        actorId: input.actor.actorId,
        action,
        reason: 'Actor is globally blocklisted or marked as blocked.',
        timestamp,
      };
    }

    if (input.actor.status === 'paused' || input.actor.status === 'revoked') {
      return {
        decision: 'deny',
        actorId: input.actor.actorId,
        action,
        reason: `Actor status is ${input.actor.status}.`,
        timestamp,
      };
    }

    if (isOwnerRole(input.actor.role, 'actor')) {
      return {
        decision: 'allow',
        actorId: input.actor.actorId,
        action,
        reason: 'Owner has unrestricted access.',
        timestamp,
      };
    }

    if (!input.bundle) {
      return {
        decision: 'deny',
        actorId: input.actor.actorId,
        action,
        reason: 'No active capability bundle bound to actor.',
        timestamp,
      };
    }

    // Exact match takes precedence
    const exactGrant = input.bundle.capabilities.find(
      (c) => c.tool.toLowerCase() === action,
    );
    if (exactGrant) {
      return {
        decision: exactGrant.grant,
        actorId: input.actor.actorId,
        action,
        reason: `Matched exact capability grant: ${exactGrant.grant}.`,
        timestamp,
      };
    }

    // Wildcard match
    const wildcardGrant = input.bundle.capabilities.find((c) => c.tool === '*');
    if (wildcardGrant) {
      return {
        decision: wildcardGrant.grant,
        actorId: input.actor.actorId,
        action,
        reason: `Matched wildcard capability grant: ${wildcardGrant.grant}.`,
        timestamp,
      };
    }

    // Fallback: outside bundle requires owner approval
    return {
      decision: 'ask-owner',
      actorId: input.actor.actorId,
      action,
      reason: 'Action is not explicitly permitted in bundle; owner approval required.',
      timestamp,
    };
  }
}
