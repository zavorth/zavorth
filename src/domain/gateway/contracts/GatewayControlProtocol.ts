/**
 * Gateway Control Protocol — Interface universal para qualquer superfície/canal falar com o gateway.
 *
 * Qualquer transporte (WebSocket, HTTP, stdio, IPC, Telegram, Discord) implementa esta interface.
 * O cliente universal não sabe nem precisa saber qual transporte está por baixo.
 */
import type { GatewayEvent } from './GatewayContract.js';

export interface TransportCapabilities {
  readonly streaming: boolean;
  readonly bidirectional: boolean;
  readonly persistent: boolean;
  readonly auth: 'bearer' | 'ticket' | 'signature' | 'none';
}

export interface GatewayTransportAdapter {
  readonly transportType: string;
  readonly capabilities: TransportCapabilities;

  // Request/Response (JSON-RPC style)
  call<T>(method: string, params?: Record<string, unknown>): Promise<T>;
  notify(method: string, params?: Record<string, unknown>): void;

  // Streaming/Subscriptions
  subscribe(channel: string, handler: (event: GatewayEvent) => void): () => void;

  // Lifecycle
  connect(): Promise<void>;
  disconnect(): void;
  onConnectionChange(listener: (connected: boolean) => void): () => void;
}

/**
 * Tipos de métodos do Gateway Control Socket (single source of truth).
 * Qualquer novo método no gateway entra aqui e fica disponível em TODAS as superfícies instantaneamente.
 */
export const GATEWAY_METHODS = {
  // Agents (Bots/Personas)
  agents: {
    list: 'agents.list',
    create: 'agents.create',
    get: 'agents.get',
    update: 'agents.update',
    delete: 'agents.delete',
  },

  // Session Groups (Rooms)
  sessions: {
    groups: {
      list: 'sessions.groups.list',
      create: 'sessions.groups.create',
      get: 'sessions.groups.get',
      update: 'sessions.groups.update',
      delete: 'sessions.groups.delete',
    },
  },

  // Room Operations
  room: {
    send: 'room.send',
    history: 'room.history',
    manage: 'room.manage',
    subscribe: 'room.subscribe',
  },

  // Session
  session: {
    state: 'session.state',
    patch: 'session.patch',
    list: 'session.list',
  },

  // Chat (legacy/single-session)
  chat: {
    send: 'chat.send',
    history: 'chat.history',
    abort: 'chat.abort',
  },

  // Approvals
  approval: {
    list: 'approval.list',
    resolve: 'approval.resolve',
  },

  // Artifacts
  artifact: {
    list: 'artifact.list',
    diff: 'artifact.diff',
  },

  // Memory
  memory: {
    recallPreview: 'memory.recall.preview',
    sourcesList: 'memory.sources.list',
  },

  // Runtime Modes
  runtime: {
    modeGet: 'runtime.mode.get',
    modeSet: 'runtime.mode.set',
    modeEscalationGet: 'runtime.modeEscalation.get',
    modeEscalationResolve: 'runtime.modeEscalation.resolve',
  },

  // Capabilities
  capability: {
    list: 'capability.list',
    enable: 'capability.enable',
    disable: 'capability.disable',
  },

  // Commands
  command: {
    exec: 'command.exec',
  },

  // Design Export
  design: {
    export: 'design.export',
    formats: 'design.formats',
    connections: 'design.connections',
    connect: 'design.connect',
    disconnect: 'design.disconnect',
  },

  // Self-modification
  selfmod: {
    preview: 'selfmod.preview',
    apply: 'selfmod.apply',
    rollback: 'selfmod.rollback',
  },

  // Gateway Runtime
  gateway: {
    runtime: 'gateway.runtime',
  },

  // Config
  config: {
    set: 'config.set',
  },

  // Cron
  cron: {
    manage: 'cron.manage',
  },
} as const;

export type GatewayMethod = typeof GATEWAY_METHODS[keyof typeof GATEWAY_METHODS][keyof typeof GATEWAY_METHODS[keyof typeof GATEWAY_METHODS]];

/**
 * Eventos que o gateway emite (server → client).
 * Tipado para type-safety em subscribe.
 */
export interface GatewayEventMap {
  'room.routed': { policy: string; recipients: string[]; turnId: string };
  'room.message': { role: string; sessionId: string; content: string; turnId: string; messageId: string };
  'room.assignment': { sessionId: string; policy: string; ok: boolean; error?: string; turnId: string };
  'room.message.delta': { sessionId: string; delta: string; accumulated: string; turnId: string };
  'sessions.changed': { sessions: string[] };
  'agents.changed': { agents: string[] };
  'groups.changed': { groups: string[] };
  'approval.requested': { approvalId: string; kind: string; payload: unknown };
  'cron.changed': { tasks: string[] };
  'gateway.heartbeat': { timestamp: string };
  'session.state': { sessionId: string; state: unknown };
}

export type GatewayEventKind = keyof GatewayEventMap;
export type GatewayEvent = { kind: GatewayEventKind; payload: GatewayEventMap[GatewayEventKind] };