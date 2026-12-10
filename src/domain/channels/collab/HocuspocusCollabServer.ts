/**
 * Hocuspocus Collaboration Server.
 * Embedded real-time CRDT synchronization server with strict route isolation,
 * binary SQLite persistence, presence integration, and graceful room eviction.
 *
 * Implements:
 * - noServer: true with /collab/:tenant/:docId isolation (zero WS gateway collisions)
 * - Safeguard 5: Graceful room eviction & ydoc.destroy() on idle
 * - Safeguard 3: Binary compaction in SQLite
 * - Safeguard 2: Agent origin tracking on direct peer connections
 */

import type http from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, WebSocket } from 'ws';
import {
  Hocuspocus,
  type onAuthenticatePayload,
  type onLoadDocumentPayload,
  type onStoreDocumentPayload,
  type onAwarenessUpdatePayload,
  type onDisconnectPayload,
  type onChangePayload,
  type beforeHandleMessagePayload,
  type beforeHandleAwarenessPayload,
  type DirectConnection,
} from '@hocuspocus/server';
import * as Y from 'yjs';
import {
  parseCrdtDocumentName,
  formatCrdtDocumentName,
  type CrdtRoomEvictionPolicy,
  CrdtRoomEvictionPolicySchema,
  AGENT_ORIGIN_PREFIX,
} from '../../surface/application/contracts/crdt/CanvasCrdtContract.js';
import type { RoomMemberRole } from '../../surface/application/contracts/room/RoomContract.js';
import { canMemberPerformAction } from '../../surface/application/contracts/room/RoomContract.js';
import { YjsSqlitePersistenceAdapter } from './YjsSqlitePersistenceAdapter.js';
import type { ActorRegistryService } from '../../../application/actors/ActorRegistryService.js';
import type { SessionPresenceService } from '../../../application/actors/SessionPresenceService.js';
import { logger } from '../../../logger.js';

export interface HocuspocusCollabServerOptions {
  readonly persistence?: YjsSqlitePersistenceAdapter;
  readonly actorRegistryService?: ActorRegistryService;
  readonly sessionPresenceService?: SessionPresenceService;
  readonly evictionPolicy?: Partial<CrdtRoomEvictionPolicy>;
  readonly diskDebounceMs?: number;
  readonly authValidator?: (token: string, documentName: string) => Promise<{
    actorId: string;
    displayName: string;
    role: RoomMemberRole;
  } | null>;
}

export interface CollabConnectionContext {
  user: {
    actorId: string;
    displayName: string;
    role: RoomMemberRole;
  };
  tenantId: string;
  documentId: string;
  isDirect?: boolean;
}

/**
 * Debounced Disk Syncer (SSD Throttling):
 * Throttles frequent CRDT state emissions to disk (tree.json, index.html)
 * with a 500ms - 1000ms window to protect local storage during typing.
 */
export class DebouncedDiskSyncer {
  private readonly pendingWrites = new Map<string, { timeout: NodeJS.Timeout; syncFn: () => Promise<void> | void }>();
  private readonly debounceMs: number;

  public constructor(debounceMs: number = 750) {
    this.debounceMs = Math.max(500, Math.min(debounceMs, 2000));
  }

  public schedule(key: string, syncFn: () => Promise<void> | void): void {
    const existing = this.pendingWrites.get(key);
    if (existing) {
      clearTimeout(existing.timeout);
    }

    const timeout = setTimeout(async () => {
      this.pendingWrites.delete(key);
      try {
        await syncFn();
      } catch (error) { logger.debug('Non-fatal write failure', error); }
    }, this.debounceMs);

    timeout.unref();
    this.pendingWrites.set(key, { timeout, syncFn });
  }

  public async flush(key: string): Promise<void> {
    const existing = this.pendingWrites.get(key);
    if (existing) {
      clearTimeout(existing.timeout);
      this.pendingWrites.delete(key);
      await existing.syncFn();
    }
  }

  public cancel(key: string): void {
    const existing = this.pendingWrites.get(key);
    if (existing) {
      clearTimeout(existing.timeout);
      this.pendingWrites.delete(key);
    }
  }

  public destroy(): void {
    for (const [_, item] of this.pendingWrites.entries()) {
      clearTimeout(item.timeout);
    }
    this.pendingWrites.clear();
  }
}

export class HocuspocusCollabServer {
  private readonly hocuspocus: Hocuspocus;
  private readonly wss: WebSocketServer;
  private readonly persistence: YjsSqlitePersistenceAdapter;
  private readonly actorRegistryService?: ActorRegistryService;
  private readonly sessionPresenceService?: SessionPresenceService;
  private readonly evictionPolicy: CrdtRoomEvictionPolicy;
  private readonly diskSyncer: DebouncedDiskSyncer;
  private readonly authValidator?: (token: string, documentName: string) => Promise<{
    actorId: string;
    displayName: string;
    role: RoomMemberRole;
  } | null>;

  private readonly evictionTimers = new Map<string, NodeJS.Timeout>();
  private readonly clientConnections = new Map<string, Set<string>>();

  public constructor(options: HocuspocusCollabServerOptions = {}) {
    this.persistence = options.persistence ?? new YjsSqlitePersistenceAdapter();
    this.actorRegistryService = options.actorRegistryService;
    this.sessionPresenceService = options.sessionPresenceService;
    this.authValidator = options.authValidator;
    this.evictionPolicy = CrdtRoomEvictionPolicySchema.parse(options.evictionPolicy ?? {});
    this.diskSyncer = new DebouncedDiskSyncer(options.diskDebounceMs ?? 750);

    this.wss = new WebSocketServer({ noServer: true });

    this.hocuspocus = new Hocuspocus({
      name: 'zavorth-collab',
      quiet: true,
      onAuthenticate: this.handleAuthenticate.bind(this),
      beforeHandleMessage: this.handleBeforeHandleMessage.bind(this),
      beforeHandleAwareness: this.handleBeforeHandleAwareness.bind(this),
      onChange: this.handleChange.bind(this),
      onLoadDocument: this.handleLoadDocument.bind(this),
      onStoreDocument: this.handleStoreDocument.bind(this),
      onAwarenessUpdate: this.handleAwarenessUpdate.bind(this),
      onDisconnect: this.handleDisconnect.bind(this),
    });
  }

  /**
   * Route isolation: handles HTTP Upgrade only for `/collab/:tenant/:docId`.
   * Returns true if handled, or false if delegated to other WebSocket servers (e.g. gateway 18789 / PTY).
   */
  public handleUpgrade(
    req: http.IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ): boolean {
    const url = req.url || '';
    const match = url.match(/^\/collab\/([^/?]+)\/([^/?]+)(?:\?.*)?$/);

    if (!match) {
      // Delegate to other WebSocket handlers without touching socket
      return false;
    }

    const tenantId = match[1] || 'local';
    const documentId = match[2] || 'default';
    const documentName = formatCrdtDocumentName(tenantId, documentId);

    this.wss.handleUpgrade(req, socket, head, (ws) => {
      // Cancel pending eviction timer if a client reconnects
      this.cancelEvictionTimer(documentName);

      this.hocuspocus.handleConnection(ws, req as unknown as Request, {
        tenantId,
        documentId,
      });
    });

    return true;
  }

  private async handleAuthenticate(data: onAuthenticatePayload): Promise<CollabConnectionContext> {
    const { token, documentName, requestParameters } = data;
    const parsed = parseCrdtDocumentName(documentName);

    if (!parsed) {
      throw new Error(`Invalid CRDT document name format: ${documentName}`);
    }

    const effectiveToken = token || requestParameters.get('token') || '';
    const requestedActorId = requestParameters.get('actorId') || '';

    // Anti-Spoofing: fail-closed rejection if external connection attempts to declare an agent origin
    if (
      effectiveToken.startsWith(AGENT_ORIGIN_PREFIX) ||
      effectiveToken.includes('agent:') ||
      requestedActorId.startsWith(AGENT_ORIGIN_PREFIX) ||
      requestedActorId.includes('agent:')
    ) {
      throw new Error('Forbidden: external WebSocket connections cannot claim agent origin (anti-spoofing)');
    }

    // 1. Custom auth validator override
    if (this.authValidator) {
      const user = await this.authValidator(effectiveToken, documentName);
      if (!user || !canMemberPerformAction(user.role, 'read')) {
        throw new Error('Unauthorized: custom validator rejected token');
      }
      return {
        user,
        tenantId: parsed.tenantId,
        documentId: parsed.documentId,
      };
    }

    // 2. Integration with ActorRegistryService if present
    if (this.actorRegistryService && effectiveToken) {
      const inviteResult = this.actorRegistryService.verifySessionInvite(effectiveToken, documentName);
      if (!inviteResult.ok) {
        throw new Error(`Unauthorized session invite: ${inviteResult.reason}`);
      }
      const role: RoomMemberRole = inviteResult.role === 'shared' ? 'operator' : 'guest';
      return {
        user: {
          actorId: `act_invite_${effectiveToken.slice(0, 8)}`,
          displayName: `Guest-${effectiveToken.slice(0, 6)}`,
          role,
        },
        tenantId: parsed.tenantId,
        documentId: parsed.documentId,
      };
    }

    // 3. Local/Default development fallback
    const role: RoomMemberRole = effectiveToken.startsWith('owner_') ? 'owner' : 'operator';
    return {
      user: {
        actorId: `act_${effectiveToken ? effectiveToken.slice(0, 8) : 'anon_client'}`,
        displayName: 'Operator',
        role,
      },
      tenantId: parsed.tenantId,
      documentId: parsed.documentId,
    };
  }

  private async handleBeforeHandleMessage(data: beforeHandleMessagePayload<CollabConnectionContext>): Promise<void> {
    // 1. Quota check: 2MB max payload per atomic mutation
    if (data.update && data.update.byteLength > 2 * 1024 * 1024) {
      throw new Error('PayloadTooLarge: CRDT update exceeds 2MB atomic mutation quota');
    }

    // 2. Anti-spoofing: if connection is NOT direct (external WebSocket), reject agent actorId
    const isDirect = Boolean(data.context?.isDirect);
    const user = data.context?.user;
    if (!isDirect && user && typeof user.actorId === 'string' && user.actorId.startsWith(AGENT_ORIGIN_PREFIX)) {
      throw new Error('Forbidden: external WebSocket cannot spoof agent origin');
    }
  }

  private async handleBeforeHandleAwareness(data: beforeHandleAwarenessPayload<CollabConnectionContext>): Promise<void> {
    const isDirect = Boolean(data.context?.isDirect);
    if (!isDirect) {
      const states = data.awareness.getStates();
      for (const [_, state] of states.entries()) {
        const user = state.user as Record<string, unknown> | undefined;
        if (user && typeof user['actorId'] === 'string' && user['actorId'].startsWith(AGENT_ORIGIN_PREFIX)) {
          throw new Error('Forbidden: external WebSocket cannot announce agent presence');
        }
      }
    }
  }

  private async handleChange(data: onChangePayload): Promise<void> {
    const { document, documentName, update } = data;
    this.persistence.storeUpdate(documentName, update, document);
  }

  private async handleLoadDocument(data: onLoadDocumentPayload): Promise<Y.Doc> {
    const { document, documentName } = data;
    this.persistence.loadDocument(documentName, document);
    return document;
  }

  private async handleStoreDocument(data: onStoreDocumentPayload): Promise<void> {
    const { document, documentName } = data;
    this.persistence.compactDocument(documentName, document);
  }

  private async handleAwarenessUpdate(data: onAwarenessUpdatePayload): Promise<void> {
    if (!this.sessionPresenceService) {
      return;
    }

    const { documentName, states } = data;

    for (const clientState of states) {
      const awarenessData = clientState.user as Record<string, unknown> | undefined;
      if (awarenessData && typeof awarenessData['actorId'] === 'string') {
        this.sessionPresenceService.recordHeartbeat({
          sessionId: documentName,
          operatorId: String(awarenessData['actorId']),
          displayName: String(awarenessData['displayName'] || 'Operator'),
          role: (awarenessData['role'] as RoomMemberRole) || 'guest',
          color: typeof awarenessData['color'] === 'string' ? awarenessData['color'] : undefined,
          isTyping: Boolean(awarenessData['isTyping']),
        });
      }
    }
  }

  private async handleDisconnect(data: onDisconnectPayload): Promise<void> {
    const { documentName, clientsCount, document, socketId } = data;

    // Track active client sockets
    let connections = this.clientConnections.get(documentName);
    if (connections) {
      connections.delete(socketId);
      if (connections.size === 0) {
        this.clientConnections.delete(documentName);
      }
    }

    // Safeguard 5: If 0 clients remain, schedule graceful room eviction
    if (clientsCount <= 1) {
      this.scheduleEvictionTimer(documentName, document);
    }
  }

  private scheduleEvictionTimer(documentName: string, document: Y.Doc): void {
    this.cancelEvictionTimer(documentName);

    const timer = setTimeout(() => {
      this.evictRoom(documentName, document);
    }, this.evictionPolicy.idleEvictionTimeoutMs);

    // Prevent timer from keeping the Node.js event loop alive in test runners
    timer.unref();
    this.evictionTimers.set(documentName, timer);
  }

  private cancelEvictionTimer(documentName: string): void {
    const existing = this.evictionTimers.get(documentName);
    if (existing) {
      clearTimeout(existing);
      this.evictionTimers.delete(documentName);
    }
  }

  /**
   * Executes graceful room eviction (Safeguard 5: Anti-Memory Leak).
   */
  public evictRoom(documentName: string, document: Y.Doc): void {
    this.cancelEvictionTimer(documentName);

    if (this.evictionPolicy.persistBeforeDestroy) {
      this.persistence.compactDocument(documentName, document);
    }

    // Destroy Y.Doc to free memory
    document.destroy();
  }

  /**
   * Opens a direct peer connection for the Zavorth Agent without WebSocket overhead.
   */
  public async openAgentPeerConnection(
    tenantId: string,
    documentId: string,
    runId: string = 'zavorth',
  ): Promise<DirectConnection> {
    const documentName = formatCrdtDocumentName(tenantId, documentId);
    this.cancelEvictionTimer(documentName);

    const direct = await this.hocuspocus.openDirectConnection(documentName, {
      user: {
        actorId: `${AGENT_ORIGIN_PREFIX}${runId}`,
        displayName: 'Zavorth Agent',
        role: 'operator' as RoomMemberRole,
      },
      tenantId,
      documentId,
      isDirect: true,
    });

    return direct as unknown as DirectConnection;
  }

  public getDiskSyncer(): DebouncedDiskSyncer {
    return this.diskSyncer;
  }

  public getHocuspocusInstance(): Hocuspocus {
    return this.hocuspocus;
  }

  public getPersistenceAdapter(): YjsSqlitePersistenceAdapter {
    return this.persistence;
  }

  public async destroy(): Promise<void> {
    this.diskSyncer.destroy();
    for (const timer of this.evictionTimers.values()) {
      clearTimeout(timer);
    }
    this.evictionTimers.clear();

    await this.hocuspocus.flushPendingStores();
    await this.hocuspocus.closeConnections();
    this.wss.close();
    this.persistence.close();
  }
}
