import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ActorIdentity,
  ActorKind,
  ActorStatus,
  ActorRole,
  ActorPermission,
} from '../../domain/governance/domain/actors/ActorIdentity.js';
import {
  DEFAULT_PUBLIC_GUEST_BUNDLE_ID,
  OWNER_CAPABILITY_BUNDLE_ID,
  type CapabilityBundle,
} from '../../domain/governance/domain/actors/CapabilityBundle.js';
import type { ActorSqliteStore } from '../../infrastructure/actors/ActorSqliteStore.js';
import { ScopedCapabilityGrantService } from '../../domain/security/ScopedCapabilityGrantService.js';
import { logger } from '@zavorth/logger';
import { CHANNEL_IDS } from '../../domain/channels/catalog/ChannelIdentifiers.js';
import { isOwnerRole } from '../../domain/governance/domain/actors/OwnerAuthority.js';

export type SessionInviteRole = 'shared' | 'read-only' | 'suggest' | 'draft';

export interface CreateSessionInviteInput {
  sessionId: string;
  inviterActorId: string;
  role: SessionInviteRole;
  ttlMinutes?: number;
  scopeNote?: string;
}

export interface SessionInviteResult {
  inviteToken: string;
  sessionId: string;
  role: SessionInviteRole;
  expiresAt: string;
}

export interface VerifySessionInviteResult {
  ok: boolean;
  reason: string;
  sessionId?: string;
  role?: SessionInviteRole;
}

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
  private readonly grantService: ScopedCapabilityGrantService;

  public constructor(
    private readonly store: ActorSqliteStore,
    grantService?: ScopedCapabilityGrantService,
  ) {
    this.grantService = grantService || new ScopedCapabilityGrantService();
  }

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
      role: 'member',
      permissions: [],
      status: 'active',
      createdAt: now,
      updatedAt: now,
      metadata: input.metadata,
    };

    this.store.upsertActor(newActor);

    // Default bundle assignment
    const bundleId = DEFAULT_PUBLIC_GUEST_BUNDLE_ID;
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
        kind: 'user',
        role: 'owner',
        permissions: ['execute_tool', 'manage_system', 'manage_actors', 'manage_surfaces'],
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
      kind: 'user',
      role: 'owner',
      permissions: ['execute_tool', 'manage_system', 'manage_actors', 'manage_surfaces'],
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

  public getOwners(): ActorIdentity[] {
    return this.store.listActors().filter((actor) => isOwnerRole(actor.role, 'actor'));
  }

  public getBySurfaceAndPermission(surface: string, permission: ActorPermission): ActorIdentity[] {
    const normalizedSurface = surface.trim().toLowerCase();
    return this.store.listActors().filter(
      (actor) => actor.surface === normalizedSurface && actor.permissions.includes(permission),
    );
  }

  public getByRole(role: ActorRole): ActorIdentity[] {
    return this.store.listActors().filter((actor) => actor.role === role);
  }

  public getByPermission(permission: ActorPermission): ActorIdentity[] {
    return this.store.listActors().filter((actor) => actor.permissions.includes(permission));
  }

  public deleteActor(actorId: string): boolean {
    return this.store.deleteActor(actorId);
  }

  public createSessionInvite(input: CreateSessionInviteInput): SessionInviteResult {
    const ttlMinutes = Math.max(1, input.ttlMinutes ?? 1440);
    const grant = this.grantService.issueGrant({
      capabilityId: `session:${input.sessionId.trim()}`,
      operations: [input.role],
      ttlMinutes,
      subjectId: input.inviterActorId.trim(),
      scopeNote: input.scopeNote || `Session invite for ${input.role} access`,
    });

    return {
      inviteToken: grant.grantId,
      sessionId: input.sessionId.trim(),
      role: input.role,
      expiresAt: grant.expiresAt,
    };
  }

  public verifySessionInvite(
    inviteToken: string,
    sessionId: string,
    requiredRole?: SessionInviteRole,
  ): VerifySessionInviteResult {
    const grant = this.grantService.listActive().find((g) => g.grantId === inviteToken);
    if (!grant) {
      const probeVerification = this.grantService.verifyGrant(inviteToken, requiredRole || 'any');
      return { ok: false, reason: probeVerification.reason };
    }

    const targetCap = `session:${sessionId.trim()}`;
    if (grant.capabilityId !== targetCap) {
      return { ok: false, reason: 'session_mismatch' };
    }

    const operationToCheck = requiredRole || grant.operations[0] || 'any';
    const verification = this.grantService.verifyGrant(inviteToken, operationToCheck);
    if (!verification.ok) {
      return { ok: false, reason: verification.reason };
    }

    const role = (grant.operations[0] as SessionInviteRole) || 'shared';
    return { ok: true, reason: 'invite_valid', sessionId: sessionId.trim(), role };
  }

  public revokeSessionInvite(inviteToken: string): boolean {
    return this.grantService.revokeGrant(inviteToken);
  }

  /**
   * Migrates legacy telegram-authorized-chats.json to ActorRegistry.
   * Called during bootstrap to migrate legacy Telegram authorized chats to the universal ActorRegistry.
   * Each chat/user pair becomes an ActorIdentity with role='owner' and full permissions.
   */
  public async migrateLegacyTelegramAuthorizedChats(): Promise<number> {
    const legacyPath = path.resolve(process.cwd(), 'data', 'runtime', 'telegram-authorized-chats.json');
    
    if (!fs.existsSync(legacyPath)) {
      logger.info('[ActorRegistry] No legacy telegram-authorized-chats.json found, skipping migration');
      return 0;
    }

    let migrated = 0;
    let skipped = 0;

    try {
      const content = fs.readFileSync(legacyPath, 'utf8');
      const snapshot = JSON.parse(fs.readFileSync(legacyPath, 'utf8')) as {
        version: number;
        updatedAt: string;
        chats: Array<{
          channelId: string;
          chatId: string;
          chatType: string;
          userId: string;
          username: string | null;
          firstName: string | null;
          lastSeenAt: string;
          source: string;
        }>;
      };

      for (const chat of snapshot.chats) {
        if (chat.channelId !== CHANNEL_IDS.telegram) {
          skipped++;
          continue;
        }

        const existing = this.store.getActorByPlatformRef(CHANNEL_IDS.telegram, chat.userId);
        
        if (existing) {
          // Update existing actor to ensure owner role and permissions
          if (!isOwnerRole(existing.role, 'actor') || !existing.permissions.includes('manage_system')) {
            const updated: ActorIdentity = {
              ...existing,
              kind: 'user',
              role: 'owner',
              permissions: ['execute_tool', 'manage_system', 'manage_actors', 'manage_surfaces'],
              updatedAt: new Date().toISOString(),
            };
            this.store.upsertActor(updated);
            this.store.bindActorToBundle(existing.actorId, OWNER_CAPABILITY_BUNDLE_ID, true);
            migrated++;
          } else {
            skipped++;
          }
        } else {
          // Create new owner actor
          const now = new Date().toISOString();
          const actorId = `act_owner_${crypto.randomBytes(6).toString('hex')}`;
          const newOwner: ActorIdentity = {
            actorId,
            surface: CHANNEL_IDS.telegram,
            platformActorRef: chat.userId,
            displayName: chat.firstName || `Telegram User ${chat.userId}`,
            kind: 'user',
            role: 'owner',
            permissions: ['execute_tool', 'manage_system', 'manage_actors', 'manage_surfaces'],
            status: 'active',
            createdAt: chat.lastSeenAt,
            updatedAt: new Date().toISOString(),
            metadata: {
              legacyChatId: chat.chatId,
              legacyChatType: chat.chatType,
              legacyUsername: chat.username,
              legacyFirstName: chat.firstName,
              legacySource: chat.source,
              migratedAt: new Date().toISOString(),
            },
          };

          this.store.upsertActor(newOwner);
          this.store.bindActorToBundle(actorId, OWNER_CAPABILITY_BUNDLE_ID, true);
          migrated++;
        }
      }

      // Backup and remove legacy file after successful migration
      const backupPath = `${legacyPath}.backup.${Date.now()}`;
      fs.copyFileSync(legacyPath, backupPath);
      fs.unlinkSync(legacyPath);
      
      logger.info(`[ActorRegistry] Migrated ${migrated} legacy Telegram authorized chats, skipped ${skipped}, backed up to ${backupPath}`);
      return migrated;
    } catch (error) {
      logger.error('[ActorRegistry] Failed to migrate legacy telegram-authorized-chats.json', error);
      throw error;
    }
  }
}
