import * as Y from 'yjs';
import {
  Awareness,
  encodeAwarenessUpdate,
  applyAwarenessUpdate,
} from 'y-protocols/awareness';
import {
  isAgentOrigin,
  mapAgentStatusToGhostAction,
  type ActorAwarenessState,
  type ActorAwarenessSelection,
  type ActorAwarenessBounds,
} from '../../../../../../domain/surface/application/contracts/crdt/CanvasCrdtContract.js';
import { deriveOperatorColor } from '../../../../../../application/actors/SessionPresenceService.js';
import type { ZavorthGhostCursorState } from '../components/ZavorthGhostCursor.js';
import type { RemoteOperatorCursorState } from '../components/RemoteOperatorCursor.js';
import { logger } from '@/shared/utils/logger';

export interface CanvasCollabClientOptions {
  readonly sessionId: string;
  readonly actorId: string;
  readonly displayName?: string;
  readonly role?: 'owner' | 'operator' | 'guest';
  /** WebSocket collaboration endpoint; null/undefined keeps the client local-only (in-memory). */
  readonly wsUrl?: string | null;
  readonly doc?: Y.Doc;
}

export type AwarenessChangeListener = (payload: {
  allStates: readonly ActorAwarenessState[];
  agentGhostCursor: ZavorthGhostCursorState | null;
  remoteHumanCursors: readonly RemoteOperatorCursorState[];
}) => void;

/**
 * CanvasCollabClient
 *
 * Real-time Collaborative Awareness and Presence Bridge for Studio Canvas:
 * - Manages Yjs Doc and Awareness state transitions conforming to PLANO-N Frente 2.
 * - Discrimina peers agentes (agent:*) de operadores humanos para direcionamento
 *   visual estrito: agentes alimentam o ZavorthGhostCursor, humanos geram RemoteOperatorCursor.
 * - Resistente a falhas, opera tanto via canal in-memory quanto sobre WebSockets.
 */
export class CanvasCollabClient {
  private readonly sessionId: string;
  private readonly actorId: string;
  private readonly displayName: string;
  private readonly role: 'owner' | 'operator' | 'guest';
  private readonly color: string;
  private readonly doc: Y.Doc;
  private readonly awareness: Awareness;
  private readonly listeners = new Set<AwarenessChangeListener>();
  private ws: WebSocket | null = null;
  private destroyed = false;

  public constructor(options: CanvasCollabClientOptions) {
    this.sessionId = options.sessionId.trim();
    this.actorId = options.actorId.trim();
    this.displayName = options.displayName?.trim() || `Operator-${this.actorId.slice(0, 6)}`;
    this.role = options.role || 'operator';
    this.color = deriveOperatorColor(this.actorId);

    this.doc = options.doc || new Y.Doc();
    this.awareness = new Awareness(this.doc);

    // Initialize local operator awareness state
    this.setLocalState({
      actorId: this.actorId,
      displayName: this.displayName,
      role: this.role,
      color: this.color,
      cursor: { x: 0, y: 0 },
      selection: null,
      isTyping: false,
      clientTimestamp: Date.now(),
    });

    this.awareness.on('change', this.handleAwarenessChange);

    if (options.wsUrl && typeof window !== 'undefined' && typeof WebSocket !== 'undefined') {
      this.initWebSocket(options.wsUrl);
    }
  }

  private handleAwarenessChange = (): void => {
    if (this.destroyed) return;
    const allStates = this.getAwarenessStates();
    const agentGhostCursor = this.computeAgentGhostCursor(allStates);
    const remoteHumanCursors = this.computeRemoteHumanCursors(allStates);

    for (const listener of this.listeners) {
      listener({
        allStates,
        agentGhostCursor,
        remoteHumanCursors,
      });
    }
  };

  public getAwareness(): Awareness {
    return this.awareness;
  }

  public getDoc(): Y.Doc {
    return this.doc;
  }

  public getSessionId(): string {
    return this.sessionId;
  }

  public getActorId(): string {
    return this.actorId;
  }

  public setLocalState(state: Partial<ActorAwarenessState>): void {
    if (this.destroyed) return;
    const current = (this.awareness.getLocalState()?.user as Partial<ActorAwarenessState>) || {};
    const merged: ActorAwarenessState = {
      actorId: this.actorId,
      displayName: this.displayName,
      role: this.role,
      color: this.color,
      selection: null,
      isTyping: false,
      clientTimestamp: Date.now(),
      ...current,
      ...state,
    };
    this.awareness.setLocalStateField('user', merged);
  }

  public updateCursor(x: number, y: number): void {
    this.setLocalState({ cursor: { x, y } });
  }

  public updateSelection(
    selection: ActorAwarenessSelection | null,
    bounds?: ActorAwarenessBounds,
  ): void {
    this.setLocalState({ selection, bounds });
  }

  public setTyping(isTyping: boolean, statusText?: string): void {
    this.setLocalState({ isTyping, statusText });
  }

  /**
   * Reads all active actor awareness states in the room.
   */
  public getAwarenessStates(): ActorAwarenessState[] {
    const states: ActorAwarenessState[] = [];
    const entries = this.awareness.getStates();

    for (const [_, clientState] of entries) {
      const user = clientState.user as ActorAwarenessState | undefined;
      if (user && typeof user.actorId === 'string' && user.actorId.trim()) {
        states.push(user);
      }
    }
    return states;
  }

  /**
   * Derives the active ZavorthGhostCursorState if an agent is present in awareness.
   */
  public computeAgentGhostCursor(
    states?: readonly ActorAwarenessState[],
  ): ZavorthGhostCursorState | null {
    const activeStates = states || this.getAwarenessStates();
    const agent = activeStates.find(
      (s) => isAgentOrigin(s.actorId) || s.role === 'agent',
    );

    if (!agent) {
      return null;
    }

    const action = agent.agentAction || mapAgentStatusToGhostAction(agent.statusText);
    const x = agent.cursor?.x ?? (agent.bounds?.x ? agent.bounds.x + agent.bounds.width / 2 : 240);
    const y = agent.cursor?.y ?? (agent.bounds?.y ? agent.bounds.y + 16 : 180);

    return {
      visible: true,
      x,
      y,
      targetX: x,
      targetY: y,
      operatorLabel: agent.displayName || 'ZAVORTH',
      operatorRole: 'agent',
      action,
      targetElementId: agent.selection?.nodeId,
      activeNodeBounds: agent.bounds || null,
      diffHash: agent.diffHash || null,
      agentKind: agent.agentKind || 'ui',
      isStreaming: agent.isStreaming,
      streamingToken: agent.streamingToken,
      vectorPath: agent.vectorPath,
    };
  }

  /**
   * Derives concurrent remote human operator cursors.
   */
  public computeRemoteHumanCursors(
    states?: readonly ActorAwarenessState[],
  ): RemoteOperatorCursorState[] {
    const activeStates = states || this.getAwarenessStates();
    const cursors: RemoteOperatorCursorState[] = [];

    for (const s of activeStates) {
      // Exclude self and exclude agents
      if (s.actorId === this.actorId || isAgentOrigin(s.actorId) || s.role === 'agent') {
        continue;
      }

      cursors.push({
        actorId: s.actorId,
        displayName: s.displayName,
        color: s.color || deriveOperatorColor(s.actorId),
        role: s.role,
        x: s.cursor?.x ?? 0,
        y: s.cursor?.y ?? 0,
        activeNodeId: s.selection?.nodeId || null,
        bounds: s.bounds || null,
        status: s.statusText,
        isTyping: s.isTyping,
      });
    }

    return cursors;
  }

  /**
   * Subscribes to awareness transitions.
   */
  public subscribe(listener: AwarenessChangeListener): () => void {
    this.listeners.add(listener);
    // Initial emit
    const allStates = this.getAwarenessStates();
    listener({
      allStates,
      agentGhostCursor: this.computeAgentGhostCursor(allStates),
      remoteHumanCursors: this.computeRemoteHumanCursors(allStates),
    });

    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Ingests a raw awareness update binary payload.
   */
  public applyAwarenessUpdate(update: Uint8Array, origin: string = 'remote'): void {
    applyAwarenessUpdate(this.awareness, update, origin);
  }

  /**
   * Encodes current local awareness update into Uint8Array.
   */
  public encodeLocalAwarenessUpdate(): Uint8Array {
    return encodeAwarenessUpdate(this.awareness, [this.doc.clientID]);
  }

  /**
   * Connects this client directly in-memory to another client or server awareness instance.
   */
  public connectInMemory(targetAwareness: Awareness): () => void {
    const onLocalChange = ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }) => {
      const changed = [...added, ...updated, ...removed];
      if (changed.length > 0) {
        const update = encodeAwarenessUpdate(this.awareness, changed);
        applyAwarenessUpdate(targetAwareness, update, this.actorId);
      }
    };

    const onTargetChange = ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }) => {
      const changed = [...added, ...updated, ...removed];
      if (changed.length > 0) {
        const update = encodeAwarenessUpdate(targetAwareness, changed);
        applyAwarenessUpdate(this.awareness, update, 'target');
      }
    };

    this.awareness.on('change', onLocalChange);
    targetAwareness.on('change', onTargetChange);

    // Initial exchange
    const initialLocal = encodeAwarenessUpdate(this.awareness, Array.from(this.awareness.getStates().keys()));
    if (initialLocal.byteLength > 0) {
      applyAwarenessUpdate(targetAwareness, initialLocal, this.actorId);
    }
    const initialTarget = encodeAwarenessUpdate(targetAwareness, Array.from(targetAwareness.getStates().keys()));
    if (initialTarget.byteLength > 0) {
      applyAwarenessUpdate(this.awareness, initialTarget, 'target');
    }

    return () => {
      this.awareness.off('change', onLocalChange);
      targetAwareness.off('change', onTargetChange);
    };
  }

  private initWebSocket(wsUrl: string): void {
    try {
      this.ws = new WebSocket(wsUrl);
      this.ws.binaryType = 'arraybuffer';

      this.ws.onmessage = (event) => {
        if (event.data instanceof ArrayBuffer) {
          const data = new Uint8Array(event.data);
          // Standard awareness message discriminator = 1
          if (data.length > 1 && data[0] === 1) {
            this.applyAwarenessUpdate(data.subarray(1), 'websocket');
          }
        }
      };

      const sendAwareness = ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }) => {
        if (this.ws?.readyState === WebSocket.OPEN) {
          const changed = [...added, ...updated, ...removed];
          if (changed.length > 0) {
            const update = encodeAwarenessUpdate(this.awareness, changed);
            const packet = new Uint8Array(update.length + 1);
            packet[0] = 1; // Awareness message identifier
            packet.set(update, 1);
            this.ws.send(packet.buffer);
          }
        }
      };

      this.awareness.on('change', sendAwareness);
    } catch (error) { logger.debug('Non-fatal WebSocket fallback to in-memory/poll mode', error); }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.awareness.off('change', this.handleAwarenessChange);
    this.awareness.destroy();
    this.listeners.clear();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
