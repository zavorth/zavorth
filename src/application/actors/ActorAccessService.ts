import type { AccessPolicyDecision } from '../../domain/actors/AccessPolicyDecision.js';
import {
  DEFAULT_PUBLIC_GUEST_BUNDLE,
  type CapabilityBundle,
} from '../../domain/actors/CapabilityBundle.js';
import { AccessDecisionPolicy } from '../../domain/actors/policies/AccessDecisionPolicy.js';
import type { ActorSqliteStore } from '../../infrastructure/actors/ActorSqliteStore.js';
import type { ActorRegistryService } from './ActorRegistryService.js';

export interface EvaluateActorAccessInput {
  readonly surface: string;
  readonly platformActorRef: string;
  readonly action: string;
}

export class ActorAccessService {
  public constructor(
    private readonly registry: ActorRegistryService,
    private readonly store: ActorSqliteStore,
  ) {}

  public evaluateAccess(input: EvaluateActorAccessInput): AccessPolicyDecision {
    const timestamp = new Date().toISOString();
    const surface = input.surface.trim().toLowerCase();
    const platformActorRef = input.platformActorRef.trim();
    const action = input.action.trim();

    // Step 1: Resolve actor from registry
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

    // Step 2: Evaluate global/surface blocklist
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

    // Step 3: Owner bypass
    if (actor.kind === 'owner') {
      return {
        decision: 'allow',
        actorId: actor.actorId,
        action,
        reason: 'Owner has unrestricted access.',
        timestamp,
      };
    }

    // Step 4: Resolve capability bundle
    const bundle: CapabilityBundle = this.store.getActorBundle(actor.actorId) || DEFAULT_PUBLIC_GUEST_BUNDLE;

    // Step 5: Evaluate bundle permissions via domain policy
    return AccessDecisionPolicy.evaluate({
      actor,
      bundle,
      action,
      isBlocked,
      currentTimeIso: timestamp,
    });
  }
}
