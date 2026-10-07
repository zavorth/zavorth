import { logger } from '../../logger.js';
import type { ZavorthMiddlewareChainService } from '../../application/middleware/ZavorthMiddlewareChainService.js';
import { RemoteMiddlewareRelay } from '../../infrastructure/middleware/RemoteMiddlewareRelay.js';
import {
  DistributedRelayConfigStore,
  type DistributedRelayConnectionConfig,
} from './DistributedRelayConfigStore.js';

export type RelayGovernanceGate = {
  readonly ok: boolean;
  readonly reason: string;
};

export type RelayActivationInput = {
  readonly endpointUrl: string;
  readonly bearerToken?: string;
  readonly surface: string;
  readonly platformActorRef: string;
};

export type RelayOperationInput = {
  readonly surface: string;
  readonly platformActorRef: string;
};

export type RelayControlStatus = {
  readonly enabled: boolean;
  readonly endpointUrl: string | null;
  readonly attached: boolean;
  readonly configuredAt: string | null;
};

export type DistributedRelayControlOptions = {
  readonly store: DistributedRelayConfigStore;
  readonly chain: Pick<ZavorthMiddlewareChainService, 'attachRelay' | 'detachRelay'>;
  readonly ownerVerifier: { isOwnerOnSurface(input: { surface: string; platformActorRef: string }): boolean };
};

/**
 * Governance control for the distributed interceptor relay. Owns the
 * persist-then-attach lifecycle: activation stores the fleet endpoint safely
 * (SQLite, restarts) AND attaches the relay to the middleware chain in-memory
 * (zero-cost when absent). Every mutation is owner-gated (isOwnerOnSurface).
 */
export class DistributedRelayControlService {
  private readonly store: DistributedRelayConfigStore;
  private readonly chain: Pick<ZavorthMiddlewareChainService, 'attachRelay' | 'detachRelay'>;
  private readonly ownerVerifier: DistributedRelayControlOptions['ownerVerifier'];
  private relay: RemoteMiddlewareRelay | null = null;

  public constructor(options: DistributedRelayControlOptions) {
    this.store = options.store;
    this.chain = options.chain;
    this.ownerVerifier = options.ownerVerifier;
  }

  public status(): RelayControlStatus {
    const config = this.store.get();
    return {
      enabled: config?.enabled ?? false,
      endpointUrl: config?.endpointUrl ?? null,
      attached: this.relay !== null,
      configuredAt: config?.createdAt ?? null,
    };
  }

  /** Called once at boot: re-attaches the relay if the persisted config says so. */
  public restoreFromPersistence(): RelayGovernanceGate {
    let persisted: DistributedRelayConnectionConfig | null = null;
    try {
      persisted = this.store.get();
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      logger.warn(`[DistributedRelayControl] reading persisted relay config failed: ${reason}`);
      return { ok: false, reason };
    }
    if (!persisted || !persisted.enabled) {
      return { ok: true, reason: 'No enabled relay connection persisted.' };
    }
    return this.attachFromConfig(persisted);
  }

  /** Tears down the attached relay's connection pool (process shutdown). */
  public dispose(): void {
    this.detachRelayInstance();
  }

  public activate(input: RelayActivationInput): RelayGovernanceGate {
    const ownership = this.assertOwner(input);
    if (!ownership.ok) {
      return ownership;
    }
    try {
      const relay = new RemoteMiddlewareRelay({
        endpointUrl: input.endpointUrl,
        bearerToken: input.bearerToken,
      });
      this.store.saveConfig({
        endpointUrl: input.endpointUrl,
        bearerToken: input.bearerToken ?? null,
      });
      this.store.setEnabled(true);
      return this.attachRelayInstance(relay);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      logger.warn(`[DistributedRelayControl] activation failed for surface ${input.surface}: ${reason}`);
      return { ok: false, reason };
    }
  }

  public deactivate(input: RelayOperationInput): RelayGovernanceGate {
    const ownership = this.assertOwner(input);
    if (!ownership.ok) {
      return ownership;
    }
    this.detachRelayInstance();
    this.store.setEnabled(false);
    logger.warn(`[DistributedRelayControl] relay disabled by owner on surface ${input.surface}`);
    return { ok: true, reason: 'Relay deactivated and disabled.' };
  }

  private attachFromConfig(config: DistributedRelayConnectionConfig): RelayGovernanceGate {
    try {
      const relay = new RemoteMiddlewareRelay({
        endpointUrl: config.endpointUrl,
        bearerToken: config.bearerToken ?? undefined,
      });
      return this.attachRelayInstance(relay);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      logger.warn(`[DistributedRelayControl] restore from persistence failed: ${reason}`);
      return { ok: false, reason };
    }
  }

  private attachRelayInstance(relay: RemoteMiddlewareRelay): RelayGovernanceGate {
    this.detachRelayInstance();
    this.relay = relay;
    this.chain.attachRelay(relay);
    return { ok: true, reason: 'Relay attached to the middleware chain.' };
  }

  private detachRelayInstance(): void {
    if (this.relay) {
      this.chain.detachRelay();
      this.relay.dispose();
      this.relay = null;
    }
  }

  private assertOwner(input: RelayOperationInput): RelayGovernanceGate {
    const isOwner = this.ownerVerifier.isOwnerOnSurface({
      surface: input.surface,
      platformActorRef: input.platformActorRef,
    });
    if (!isOwner) {
      return {
        ok: false,
        reason: `Relay governance restricted to the registered owner on surface "${input.surface}" (reject without side effects).`,
      };
    }
    return { ok: true, reason: '' };
  }
}
