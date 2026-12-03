/**
 * UniversalGatewayClient — Cliente agnóstico que funciona com QUALQUER transporte.
 *
 * Não sabe se é WebSocket, HTTP, stdio, IPC, Telegram, Discord.
 * Só fala JSON-RPC sobre o GatewayControlProtocol.
 *
 * Superfícies atuais e futuras usam ESTE client. Zero acoplamento a transporte.
 */
import type {
  GatewayTransportAdapter,
  GatewayMethod,
  GATEWAY_METHODS,
  GatewayEvent,
  GatewayEventMap,
  GatewayEventKind,
  TransportCapabilities,
} from '../../../gateway/contracts/GatewayControlProtocol.js';
import type { SessionSummary } from '../../../../../packages/gateway-client-core/src/protocol.js';

export interface UniversalGatewayClientDeps {
  transport: GatewayTransportAdapter;
  defaultSessionId: string;
}

export class UniversalGatewayClient {
  private readonly transport: GatewayTransportAdapter;
  private readonly defaultSessionId: string;
  private readonly pendingRequests = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void; timeout: ReturnType<typeof setTimeout> }>();
  private requestId = 0;

  constructor(deps: UniversalGatewayClientDeps) {
    this.transport = deps.transport;
    this.defaultSessionId = deps.defaultSessionId;
    this.setupEventHandlers();
  }

  private setupEventHandlers(): void {
    this.transport.onConnectionChange((connected) => {
      if (!connected) {
        // Rejeita requests pendentes
        for (const [, pending] of this.pendingRequests) {
          clearTimeout(pending.timeout);
          pending.reject(new Error('Transport disconnected'));
        }
        this.pendingRequests.clear();
      }
    });
  }

  // ==========================================
  // LOW-LEVEL: Método genérico (agentic/futuro)
  // ==========================================
  async call<T>(method: GatewayMethod | string, params?: Record<string, unknown>): Promise<T> {
    const id = `${Date.now()}-${++this.requestId}`;
    const timeoutMs = 30000;

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(id);
        reject(new Error(`Timeout calling ${method}`));
      }, timeoutMs);

      this.pendingRequests.set(id, { resolve: resolve as (v: unknown) => void, reject, timeout });

      this.transport.call<T>(method, params).then((v) => resolve(v)).catch(reject);
    });
  }

  notify(method: GatewayMethod | string, params?: Record<string, unknown>): void {
    this.transport.notify(method, params);
  }

  subscribe(kind: GatewayEventKind, handler: (event: GatewayEvent) => void): () => void {
    return this.transport.subscribe(kind, handler);
  }

  // ==========================================
  // HIGH-LEVEL: API tipada por domínio (DX)
  // ==========================================

  // ---- Agents (Bots/Personas) ----
  readonly agents = {
    list: () => this.call<GatewayAgentSummary[]>('agents.list'),
    create: (input: GatewayAgentCreateInput) => this.call<GatewayAgentSummary>('agents.create', input),
    get: (agentId: string) => this.call<GatewayAgentSummary | null>('agents.get', { agentId }),
    update: (input: GatewayAgentUpdateInput) => this.call<GatewayAgentSummary | null>('agents.update', input),
    delete: (agentId: string) => this.call<{ ok: boolean; agentId: string }>('agents.delete', { agentId }),
  };

  // ---- Session Groups (Rooms) ----
  readonly rooms = {
    list: () => this.call<GatewaySessionGroupRecord[]>('sessions.groups.list'),
    create: (input: GatewaySessionGroupCreateInput) => this.call<GatewaySessionGroupRecord>('sessions.groups.create', input),
    get: (groupId: string) => this.call<GatewaySessionGroupRecord | null>('sessions.groups.get', { groupId }),
    update: (groupId: string, input: GatewaySessionGroupUpdateInput) =>
      this.call<GatewaySessionGroupRecord | null>('sessions.groups.update', { groupId, ...input }),
    delete: (groupId: string) => this.call<{ ok: boolean; groupId: string }>('sessions.groups.delete', { groupId }),

    // Room Operations
    send: (groupId: string, message: string, sessionId?: string, platform = 'web') =>
      this.call<GatewayRoomSendOutcome>('room.send', { groupId, message, sessionId: sessionId || this.defaultSessionId, platform }),
    history: (groupId: string, options?: { limit?: number; before?: string | null }) =>
      this.call<GatewayRoomHistoryPage>('room.history', { groupId, ...options }),
    manage: (params: RoomManageParams) =>
      this.call<unknown>('room.manage', { ...params, sessionId: params.sessionId || this.defaultSessionId }),
    subscribe: (groupId: string, handler: (event: GatewayEvent) => void) =>
      this.transport.subscribe(`room.${groupId}`, handler),
  };

  // ---- Session ----
  readonly session = {
    state: (sessionId?: string) =>
      this.call<SessionStatePayload>('session.state', { sessionId: sessionId || this.defaultSessionId }),
    patch: (params: Record<string, unknown>) => this.call('session.patch', params),
    list: () => this.call<SessionSummary[]>('session.list'),
  };

  // ---- Chat (legacy single-session) ----
  readonly chat = {
    send: (message: string, sessionId?: string) =>
      this.call('chat.send', { message, sessionId: sessionId || this.defaultSessionId }),
    history: (sessionId: string, options?: { limit?: number }) =>
      this.call('chat.history', { sessionId, ...options }),
    abort: (sessionId: string) => this.call('chat.abort', { sessionId }),
  };

  // ---- Approvals ----
  readonly approval = {
    list: () => this.call('approval.list'),
    resolve: (approvalId: string, decision: 'allow' | 'deny', reason?: string) =>
      this.call('approval.resolve', { approvalId, decision, reason }),
  };

  // ---- Artifacts ----
  readonly artifact = {
    list: (sessionId?: string) => this.call('artifact.list', { sessionId }),
    diff: (artifactId: string) => this.call('artifact.diff', { artifactId }),
  };

  // ---- Memory ----
  readonly memory = {
    recallPreview: (query: string, options?: { limit?: number }) =>
      this.call('memory.recall.preview', { query, ...options }),
    sourcesList: () => this.call('memory.sources.list'),
  };

  // ---- Runtime Modes ----
  readonly runtime = {
    modeGet: () => this.call('runtime.mode.get'),
    modeSet: (mode: string) => this.call('runtime.mode.set', { mode }),
    modeEscalationGet: () => this.call('runtime.modeEscalation.get'),
    modeEscalationResolve: (escalationId: string, decision: string) =>
      this.call('runtime.modeEscalation.resolve', { escalationId, decision }),
  };

  // ---- Capabilities ----
  readonly capability = {
    list: () => this.call('capability.list'),
    enable: (capabilityId: string) => this.call('capability.enable', { capabilityId }),
    disable: (capabilityId: string) => this.call('capability.disable', { capabilityId }),
  };

  // ---- Command Execution ----
  readonly command = {
    exec: (command: string, args?: string[], options?: Record<string, unknown>) =>
      this.call('command.exec', { command, args, ...options }),
  };

  // ---- Design Export ----
  readonly design = {
    export: (format: string, title: string) => this.call('design.export', { format, title }),
    formats: () => this.call('design.formats'),
    connections: () => this.call('design.connections'),
    connect: (service: string, token: string) => this.call('design.connect', { service, token }),
    disconnect: (service: string) => this.call('design.disconnect', { service }),
  };

  // ---- Self-modification ----
  readonly selfmod = {
    preview: (plan: unknown) => this.call('selfmod.preview', { plan }),
    apply: (plan: unknown) => this.call('selfmod.apply', { plan }),
    rollback: (checkpointId: string) => this.call('selfmod.rollback', { checkpointId }),
  };

  // ---- Gateway ----
  readonly gateway = {
    runtime: () => this.call('gateway.runtime'),
  };

  // ---- Config ----
  readonly config = {
    set: (key: string, value: unknown) => this.call('config.set', { key, value }),
  };

  // ---- Cron ----
  readonly cron = {
    manage: (params: Record<string, unknown>) => this.call('cron.manage', params),
  };

  // ==========================================
  // Lifecycle
  // ==========================================
  async connect(): Promise<void> {
    await this.transport.connect();
  }

  disconnect(): void {
    this.transport.disconnect();
  }

  onConnectionChange(listener: (connected: boolean) => void): () => void {
    return this.transport.onConnectionChange(listener);
  }

  getTransportType(): string {
    return this.transport.transportType;
  }

  getCapabilities(): TransportCapabilities {
    return this.transport.capabilities;
  }
}

// ==========================================
// Types (importados do gateway ou definidos aqui)
// ==========================================
import type {
  GatewayAgentSummary,
  GatewayAgentCreateInput,
  GatewayAgentUpdateInput,
} from '../../../gateway/application/GatewayAgentDirectoryService.js';
import type {
  GatewaySessionGroupRecord,
  GatewaySessionGroupCreateInput,
  GatewaySessionGroupUpdateInput,
} from '../../../gateway/application/GatewaySessionGroupCatalogService.js';
import type { GatewayRoomSendOutcome } from '../../../gateway/zavorth-gateway-control-socket/controlSocketRoom.js';
import type { GatewayRoomTranscriptPage as GatewayRoomHistoryPage } from '../../../gateway/application/GatewayRoomTranscriptService.js';

export type SessionStatePayload = {
  readonly sessionId: string;
  readonly [key: string]: unknown;
};

export type RoomManageParams = {
  op: 'create' | 'invite' | 'set_leader' | 'set_policy' | 'send';
  groupId?: string;
  name?: string;
  sessionIds?: string[];
  leaderSessionId?: string | null;
  routing?: 'everyone' | 'lead' | 'auto';
  memberId?: string;
  message?: string;
  sessionId?: string;
};