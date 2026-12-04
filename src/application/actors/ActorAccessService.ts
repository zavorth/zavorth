import type { AccessPolicyDecision } from '../../domain/governance/domain/actors/AccessPolicyDecision.js';
import {
  DEFAULT_PUBLIC_GUEST_BUNDLE,
  type CapabilityBundle,
} from '../../domain/governance/domain/actors/CapabilityBundle.js';
import { AccessDecisionPolicy } from '../../domain/governance/domain/actors/policies/AccessDecisionPolicy.js';
import type { ActorSqliteStore } from '../../infrastructure/actors/ActorSqliteStore.js';
import type { ActorRegistryService } from './ActorRegistryService.js';
import { isOwnerRole } from '../../domain/governance/domain/actors/OwnerAuthority.js';

export interface EvaluateActorAccessInput {
  readonly surface: string;
  readonly platformActorRef: string;
  readonly action: string;
}

export interface IsOwnerOnSurfaceInput {
  readonly surface: string;
  readonly platformActorRef: string;
}

export class ActorAccessService {
  public constructor(
    private readonly registry: ActorRegistryService,
    private readonly store: ActorSqliteStore,
  ) {}

  /**
   * Single owner-resolution point for consent challenges and governance
   * actions. Mirrors the owner path of evaluateAccess exactly: registered
   * actor, not blocked on the surface, kind === 'owner'. Unknown actors fail
   * closed and no surface receives special-cased treatment — Telegram,
   * Discord, Web, and future channels resolve through the same store.
   */
  public isOwnerOnSurface(input: IsOwnerOnSurfaceInput): boolean {
    const surface = input.surface.trim().toLowerCase();
    const platformActorRef = input.platformActorRef.trim();
    const actor = this.registry.getActorByPlatformRef(surface, platformActorRef);
    if (!actor) {
      return false;
    }
    if (this.store.isBlocked(platformActorRef, surface)) {
      return false;
    }
    return isOwnerRole(actor.role, 'actor');
  }

  public evaluateAccess(input: EvaluateActorAccessInput): AccessPolicyDecision {
    const timestamp = new Date().toISOString();
    const surface = input.surface.trim().toLowerCase();
    const platformActorRef = input.platformActorRef.trim();
    const action = input.action.trim();

    const actor = this.registry.getActorByPlatformRef(surface, platformActorRef);
    if (!actor) {
      return {
        decision: 'deny',
        actorId: 'unknown',
        action,
        reason: `Actor "${platformActorRef}" on surface "${surface}" is not registered; fail-closed.`,
        timestamp,
      };
    }

    const isBlocked = this.store.isBlocked(platformActorRef, surface);
    if (isBlocked) {
      return {
        decision: 'deny',
        actorId: actor.actorId,
        action,
        reason: `Actor "${platformActorRef}" is blocked on surface "${surface}".`,
        timestamp,
      };
    }

    if (isOwnerRole(actor.role, 'actor')) {
      return {
        decision: 'allow',
        actorId: actor.actorId,
        action,
        reason: 'Owner has unrestricted access.',
        timestamp,
      };
    }

    const bundle: CapabilityBundle = this.store.getActorBundle(actor.actorId) || DEFAULT_PUBLIC_GUEST_BUNDLE;

    return AccessDecisionPolicy.evaluate({
      actor,
      bundle,
      action,
      isBlocked,
      currentTimeIso: timestamp,
    });
  }
}
