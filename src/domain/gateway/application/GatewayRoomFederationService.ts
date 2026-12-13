/**
 * GatewayRoomFederationService — multi-machine room peering, authority-epoch
 * fencing, and idempotent turn dispatch (`room:<task>:<generation>`) so
 * cross-machine group chats never double-execute on retries or failovers.
 */

export const PEER_GRANT_MIN_TTL_MS = 60_000;
export const PEER_GRANT_MAX_TTL_MS = 86_400_000;
export const IDEMPOTENCY_CLOSURE_TTL_MS = 30 * 86_400_000;

export interface FederatedPeerGrant {
  readonly grantId: string;
  readonly roomId: string;
  readonly memberId: string;
  readonly installationId: string;
  readonly targetUrl: string;
  readonly capabilityDigest: string;
  readonly authorityGatewayId: string;
  readonly authorityEpoch: number;
  readonly issuedAt: number;
  readonly expiresAt: number;
  readonly revokedAt?: number;
}

export type RoomTurnIdempotencyState = 'in_flight' | 'completed' | 'discarded';

export interface RoomTurnIdempotencyEntry {
  readonly key: string;
  readonly roomId: string;
  readonly memberId: string;
  readonly taskId: string;
  readonly generation: number;
  readonly authorityEpoch: number;
  readonly state: RoomTurnIdempotencyState;
  readonly createdAt: number;
  readonly closedAt?: number;
  readonly expiresAt: number;
}

export type ClaimTurnResult =
  | { readonly admitted: true; readonly entry: RoomTurnIdempotencyEntry }
  | {
      readonly admitted: false;
      readonly reason: 'duplicate_in_flight' | 'already_completed' | 'discarded' | 'stale_epoch' | 'grant_invalid';
      readonly existing?: RoomTurnIdempotencyEntry;
    };

export function buildRoomTurnIdempotencyKey(taskId: string, generation: number): string {
  const safeTask = taskId.trim();
  const safeGen = Math.max(0, Math.floor(generation));
  return `room:${safeTask}:${safeGen}`;
}

export class GatewayRoomFederationService {
  private readonly peersByRoom = new Map<string, Map<string, FederatedPeerGrant>>();
  private readonly authorityEpochByRoom = new Map<string, number>();
  private readonly idempotencyLedger = new Map<string, RoomTurnIdempotencyEntry>();

  public getAuthorityEpoch(roomId: string): number {
    return this.authorityEpochByRoom.get(roomId) ?? 1;
  }

  /**
   * Promotes a new room authority, monotonically bumping `authorityEpoch` to
   * fence stale writers from previous gateways.
   */
  public promoteRoomAuthority(roomId: string): number {
    const nextEpoch = this.getAuthorityEpoch(roomId) + 1;
    this.authorityEpochByRoom.set(roomId, nextEpoch);
    return nextEpoch;
  }

  public registerPeerGrant(input: {
    readonly grantId: string;
    readonly roomId: string;
    readonly memberId: string;
    readonly installationId: string;
    readonly targetUrl: string;
    readonly capabilityDigest: string;
    readonly authorityGatewayId: string;
    readonly ttlMs?: number;
    readonly now?: number;
  }): FederatedPeerGrant {
    const now = input.now ?? Date.now();
    const clampedTtl = Math.max(
      PEER_GRANT_MIN_TTL_MS,
      Math.min(PEER_GRANT_MAX_TTL_MS, input.ttlMs ?? PEER_GRANT_MAX_TTL_MS),
    );
    const grant: FederatedPeerGrant = {
      grantId: input.grantId,
      roomId: input.roomId,
      memberId: input.memberId,
      installationId: input.installationId,
      targetUrl: input.targetUrl,
      capabilityDigest: input.capabilityDigest,
      authorityGatewayId: input.authorityGatewayId,
      authorityEpoch: this.getAuthorityEpoch(input.roomId),
      issuedAt: now,
      expiresAt: now + clampedTtl,
    };

    let roomPeers = this.peersByRoom.get(input.roomId);
    if (!roomPeers) {
      roomPeers = new Map<string, FederatedPeerGrant>();
      this.peersByRoom.set(input.roomId, roomPeers);
    }
    roomPeers.set(input.memberId, grant);
    return grant;
  }

  public revokePeerGrant(roomId: string, memberId: string, now = Date.now()): boolean {
    const roomPeers = this.peersByRoom.get(roomId);
    const existing = roomPeers?.get(memberId);
    if (!existing) return false;
    roomPeers?.set(memberId, { ...existing, revokedAt: now });
    return true;
  }

  public listActivePeers(roomId: string, now = Date.now()): readonly FederatedPeerGrant[] {
    const roomPeers = this.peersByRoom.get(roomId);
    if (!roomPeers) return [];
    const active: FederatedPeerGrant[] = [];
    for (const grant of roomPeers.values()) {
      if (!grant.revokedAt && grant.expiresAt > now) {
        active.push(grant);
      }
    }
    return active;
  }

  /**
   * Claims a peer turn under idempotency key `room:<task>:<generation>`.
   * Refuses stale authority epochs, revoked/expired grants, and duplicate or
   * discarded turn keys.
   */
  public claimPeerTurn(input: {
    readonly roomId: string;
    readonly memberId: string;
    readonly taskId: string;
    readonly generation: number;
    readonly authorityEpoch: number;
    readonly now?: number;
  }): ClaimTurnResult {
    const now = input.now ?? Date.now();
    const currentEpoch = this.getAuthorityEpoch(input.roomId);
    if (input.authorityEpoch < currentEpoch) {
      return { admitted: false, reason: 'stale_epoch' };
    }

    const grant = this.peersByRoom.get(input.roomId)?.get(input.memberId);
    if (!grant || grant.revokedAt || grant.expiresAt <= now) {
      return { admitted: false, reason: 'grant_invalid' };
    }

    const key = buildRoomTurnIdempotencyKey(input.taskId, input.generation);
    const scopedKey = `${input.roomId}:${input.memberId}:${key}`;
    const existing = this.idempotencyLedger.get(scopedKey);
    if (existing && existing.expiresAt > now) {
      if (existing.state === 'in_flight') {
        return { admitted: false, reason: 'duplicate_in_flight', existing };
      }
      if (existing.state === 'completed') {
        return { admitted: false, reason: 'already_completed', existing };
      }
      return { admitted: false, reason: 'discarded', existing };
    }

    const entry: RoomTurnIdempotencyEntry = {
      key,
      roomId: input.roomId,
      memberId: input.memberId,
      taskId: input.taskId,
      generation: input.generation,
      authorityEpoch: input.authorityEpoch,
      state: 'in_flight',
      createdAt: now,
      expiresAt: now + IDEMPOTENCY_CLOSURE_TTL_MS,
    };
    this.idempotencyLedger.set(scopedKey, entry);
    return { admitted: true, entry };
  }

  public closePeerTurn(
    roomId: string,
    memberId: string,
    taskId: string,
    generation: number,
    outcome: 'completed' | 'discarded',
    now = Date.now(),
  ): RoomTurnIdempotencyEntry | null {
    const key = buildRoomTurnIdempotencyKey(taskId, generation);
    const scopedKey = `${roomId}:${memberId}:${key}`;
    const existing = this.idempotencyLedger.get(scopedKey);
    if (!existing) return null;
    const closed: RoomTurnIdempotencyEntry = {
      ...existing,
      state: outcome,
      closedAt: now,
      expiresAt: now + IDEMPOTENCY_CLOSURE_TTL_MS,
    };
    this.idempotencyLedger.set(scopedKey, closed);
    return closed;
  }

  public exportSnapshot(): {
    readonly peers: readonly FederatedPeerGrant[];
    readonly epochs: Readonly<Record<string, number>>;
    readonly ledger: Readonly<Record<string, RoomTurnIdempotencyEntry>>;
  } {
    const peers: FederatedPeerGrant[] = [];
    for (const roomPeers of this.peersByRoom.values()) {
      for (const grant of roomPeers.values()) {
        peers.push(grant);
      }
    }
    return {
      peers,
      epochs: Object.fromEntries(this.authorityEpochByRoom.entries()),
      ledger: Object.fromEntries(this.idempotencyLedger.entries()),
    };
  }

  public importSnapshot(snapshot: {
    readonly peers?: readonly FederatedPeerGrant[];
    readonly epochs?: Readonly<Record<string, number>>;
    readonly ledger?: Readonly<Record<string, RoomTurnIdempotencyEntry>>;
  }): void {
    if (snapshot.epochs) {
      for (const [roomId, epoch] of Object.entries(snapshot.epochs)) {
        if (typeof epoch === 'number' && Number.isFinite(epoch) && epoch >= 1) {
          this.authorityEpochByRoom.set(roomId, Math.floor(epoch));
        }
      }
    }
    if (snapshot.peers) {
      for (const grant of snapshot.peers) {
        if (grant && typeof grant.roomId === 'string' && typeof grant.memberId === 'string') {
          let roomPeers = this.peersByRoom.get(grant.roomId);
          if (!roomPeers) {
            roomPeers = new Map<string, FederatedPeerGrant>();
            this.peersByRoom.set(grant.roomId, roomPeers);
          }
          roomPeers.set(grant.memberId, grant);
        }
      }
    }
    if (snapshot.ledger) {
      for (const [key, entry] of Object.entries(snapshot.ledger)) {
        if (entry && typeof entry.key === 'string') {
          this.idempotencyLedger.set(key, entry);
        }
      }
    }
  }
}
