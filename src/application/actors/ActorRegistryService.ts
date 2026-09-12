import crypto from 'node:crypto';
import type {
  ActorIdentity,
  ActorKind,
  ActorStatus,
} from '../../domain/actors/ActorIdentity.js';
import {
  DEFAULT_PUBLIC_GUEST_BUNDLE_ID,
  OWNER_CAPABILITY_BUNDLE_ID,
  type CapabilityBundle,
} from '../../domain/actors/CapabilityBundle.js';
import type { ActorSqliteStore } from '../../infrastructure/actors/ActorSqliteStore.js';

export interface ResolveOrCreateActorInput {
  readonly surface: string;
  readonly platformActorRef: string;
  readonly displayName?: string;
  readonly defaultKind?: ActorKind;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface RegisterOwnerInput {
  readonly surface: string;
  readonly platformActorRef: string;
  readonly displayName?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export class ActorRegistryService {
  public constructor(private readonly store: ActorSqliteStore) {}

  public resolveOrCreateActor(input: ResolveOrCreateActorInput): ActorIdentity {
    const surface = input.surface.trim().toLowerCase();
    const platformActorRef = input.platformActorRef.trim();

    const existing = this.store.getActorByPlatformRef(surface, platformActorRef);
    if (existing) {
      return existing;
    }

    const now = new Date().toISOString();
    const actorId = `act_${crypto.randomBytes(8).toString('hex')}`;
    const kind: ActorKind = input.defaultKind || 'guest';
    const displayName = input.displayName?.trim() || `${surface}_user_${platformActorRef.slice(0, 8)}`;

    const newActor: ActorIdentity = {
      actorId,
      surface,
      platformActorRef,
      displayName,
      kind,
      status: 'active',
      createdAt: now,
      updatedAt: now,
      metadata: input.metadata,
    };

    this.store.upsertActor(newActor);

    // Default bundle assignment
    const bundleId = kind === 'owner' ? OWNER_CAPABILITY_BUNDLE_ID : DEFAULT_PUBLIC_GUEST_BUNDLE_ID;
    this.store.bindActorToBundle(actorId, bundleId, true);

    return newActor;
  }

  public registerOwner(input: RegisterOwnerInput): ActorIdentity {
    const surface = input.surface.trim().toLowerCase();
    const platformActorRef = input.platformActorRef.trim();

    const existing = this.store.getActorByPlatformRef(surface, platformActorRef);
    const now = new Date().toISOString();

    if (existing) {
      const updated: ActorIdentity = {
        ...existing,
        kind: 'owner',
        status: 'active',
        displayName: input.displayName?.trim() || existing.displayName,
        updatedAt: now,
        metadata: input.metadata ? { ...existing.metadata, ...input.metadata } : existing.metadata,
      };
      this.store.upsertActor(updated);
      this.store.bindActorToBundle(updated.actorId, OWNER_CAPABILITY_BUNDLE_ID, true);
      return updated;
    }

    const actorId = `act_owner_${crypto.randomBytes(6).toString('hex')}`;
    const newOwner: ActorIdentity = {
      actorId,
      surface,
      platformActorRef,
      displayName: input.displayName?.trim() || `Owner (${surface})`,
      kind: 'owner',
      status: 'active',
      createdAt: now,
      updatedAt: now,
      metadata: input.metadata,
    };

    this.store.upsertActor(newOwner);
    this.store.bindActorToBundle(actorId, OWNER_CAPABILITY_BUNDLE_ID, true);
    return newOwner;
  }

  public getActorById(actorId: string): ActorIdentity | null {
    return this.store.getActorById(actorId);
  }

  public getActorByPlatformRef(surface: string, platformActorRef: string): ActorIdentity | null {
    return this.store.getActorByPlatformRef(surface.trim().toLowerCase(), platformActorRef.trim());
  }

  public updateActorStatus(actorId: string, status: ActorStatus): void {
    this.store.updateActorStatus(actorId, status);
  }

  public bindBundle(actorId: string, bundleId: string, isLive = true): void {
    this.store.bindActorToBundle(actorId, bundleId, isLive);
  }

  public getActorBundle(actorId: string): CapabilityBundle | null {
    return this.store.getActorBundle(actorId);
  }

  public listActors(): ActorIdentity[] {
    return this.store.listActors();
  }

  public deleteActor(actorId: string): boolean {
    return this.store.deleteActor(actorId);
  }
}
