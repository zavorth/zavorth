import type * as http from 'http';
import type {
  GatewayControlEventKind,
  GatewayCanonicalSessionBundle,
  GatewayCanonicalStatePayload,
} from '../../../contracts/channel/GatewayContract.js';
import {
  GATEWAY_CONTRACT_VERSION,
  GATEWAY_WS_PROTOCOL_VERSION,
} from '../../../contracts/channel/GatewayContract.js';

import type { DesktopResourceSnapshot } from '../../../contracts/external/DesktopResourceContract.js';
import type { ZavorthGatewayRuntimeSnapshot } from '../application/ZavorthGatewayRuntimeService.js';
import type { GatewayRoomRoutingService } from '../application/GatewayRoomRoutingService.js';
import type { GatewayRoomContentRouter } from './controlSocketRoom.js';
import type {
  ConversationAuthContext,
  GatewayConversationService,
} from '../application/GatewayConversationService.js';
import type { GatewayConversationRealtimeService } from '../application/GatewayConversationRealtimeService.js';
import type { GatewayThreadPinFollowService } from '../application/GatewayThreadPinFollowService.js';
import type { GatewayConversationApprovalService } from '../application/GatewayConversationApprovalService.js';
import type { WebRealtimeEvent } from '../../surface/infrastructure/session/WebRealtimeService.js';
import { BrowserScreenService } from '../../ecosystem/tool-runtime/tools/browser/BrowserScreenService.js';

export type GatewayCallerAuthContext = {
  readonly deviceId: string | null;
  readonly role: string;
  readonly scopes: readonly string[];
  readonly isAdmin: boolean;
  readonly isDeviceTokenAuth: boolean;
};

export type GatewayControlReplayMode = 'none' | 'state' | 'full';

export type GatewayControlSocketRequest = {
  id?: string | null;
  method?: string | null;
  params?: Record<string, unknown> | null;
};

export type GatewayControlSocketResponse =
  | {
      type: 'response';
      id: string | null;
      ok: true;
      result: unknown;
    }
  | {
      type: 'response';
      id: string | null;
      ok: false;
      error: {
        code: string;
        message: string;
      };
    };

export type GatewayControlSocketReady = {
  type: 'ready';
  protocolVersion: typeof GATEWAY_WS_PROTOCOL_VERSION;
  contractVersion: typeof GATEWAY_CONTRACT_VERSION;
  sessionId: string;
  chatId: string;
  methods: string[];
  replayModes: GatewayControlReplayMode[];
  controlPlane: ZavorthGatewayRuntimeSnapshot['controlPlane'];
};

export type GatewayControlSocketEvent =
  | GatewayControlSocketReady
  | {
      type: 'runtime';
      sessionId: string;
      payload: ZavorthGatewayRuntimeSnapshot;
    }
  | {
      type: 'hydrate';
      sessionId: string;
      replayMode: GatewayControlReplayMode;
      state: GatewayCanonicalStatePayload | null;
      history: GatewayCanonicalSessionBundle | null;
    }
  | {
      type: 'event';
      sessionId: string;
      channel: 'realtime';
      event:
        | (WebRealtimeEvent & { kind: GatewayControlEventKind })
        | {
            id: string;
            type: 'resource';
            createdAt: string;
            kind: 'health.resource';
            payload: DesktopResourceSnapshot;
          };
    }
  | {
      type: 'heartbeat';
      sessionId: string;
      createdAt: string;
    }
  | {
      type: 'warning';
      sessionId: string | null;
      message: string;
    }
  | GatewayControlSocketResponse;

export interface PatchSessionParams {
  sessionId: string;
  label?: string | null;
  workspaceHint?: string | null;
  pinned?: boolean;
  modelProfile?: string | null;
}

export interface ResolveApprovalParams {
  approvalId: string;
  decision: 'approve' | 'reject';
  sessionId?: string | null;
  scope?: string | null;
  approvalCode?: string | null;
  requestedBy?: string | null;
}

export interface ListArtifactsParams {
  sessionId: string;
  toolRunId?: string | null;
}

export interface ReadArtifactDiffParams {
  sessionId: string;
  toolRunId: string;
  path?: string | null;
}

export interface PreviewMemoryRecallParams {
  sessionId: string;
  query?: string | null;
  limit?: number | null;
}

export interface GetModeEscalationParams {
  sessionId: string;
}

export interface SetProductModeParams {
  mode: string;
  requestedBy?: string | null;
}

export interface ResolveModeEscalationParams {
  requestId: string;
  decision: 'approve' | 'reject';
  scope?: string | null;
  requestedBy?: string | null;
}

export interface EnableCapabilityParams {
  capabilityId: string;
  sessionId?: string | null;
  scope?: string | null;
  reason?: string | null;
  requestedBy?: string | null;
  sourceSurface?: string | null;
}

export interface DisableCapabilityParams {
  capabilityId: string;
  requestedBy?: string | null;
}

export interface PreviewSelfmodParams {
  mode: 'file' | 'goal';
  filePath?: string | null;
  instruction?: string | null;
  goal?: string | null;
  requestedBy?: string | null;
}

export interface ApplySelfmodParams {
  previewId: string;
  sessionId?: string | null;
  requestedBy?: string | null;
}

export interface RollbackSelfmodParams {
  changeId: string;
  requestedBy?: string | null;
}

export interface ExecuteSurfaceCommandParams {
  text: string;
  sessionId?: string | null;
  requestedBy?: string | null;
}

export interface RenderDesignExportParams {
  format: string;
  title: string;
  author?: string | null;
  markdownText?: string | null;
  snapshotDataUrl?: string | null;
}

export interface ReadCanvasDocumentParams {
  sessionId: string;
}

export interface WriteCanvasDocumentParams {
  sessionId: string;
  content: string;
  language?: string | null;
}

export interface CanvasDocumentStreamChunkEvent {
  readonly sessionId: string;
  readonly delta: string;
  readonly accumulated: string;
  readonly chunkIndex: number;
  readonly done: boolean;
}

export interface GenerateCanvasDocumentParams {
  sessionId: string;
  prompt: string;
  model?: string;
  onStreamDelta?: (event: CanvasDocumentStreamChunkEvent) => void;
}

export interface ConnectDesignExportParams {
  service: string;
  token: string;
}

export interface DisconnectDesignExportParams {
  service: string;
}

export interface AbortChatParams {
  sessionId: string;
  requestedBy?: string | null;
}

export interface BuildRuntimeParams {
  sessionId: string | null;
  chatId: string | null;
  userId: string | null;
}

export type GatewayCodexControlOutcome =
  | { ok: true; result: unknown }
  | { ok: false; code: string; message: string };

export interface GatewayCodexControlHandlerLike {
  handle(method: string, params: Record<string, unknown>): Promise<GatewayCodexControlOutcome>;
}

export type GatewayControlSocketDeps = {
  path?: string;
  authorize?: (req: http.IncomingMessage, url: URL) => boolean;
  unavailableReason?: string | null;
  resolveSessionId: (url: URL) => string;
  createSession: () => string;
  getChatId: (sessionId: string) => string;
  getUserId: () => string | null;
  ensureSession: (sessionId: string) => void;
  captureBaseline: (sessionId: string) => Promise<void>;
  subscribeRealtime: (sessionId: string, listener: (event: WebRealtimeEvent) => void) => () => void;
  buildCanonicalState: (sessionId: string) => Promise<GatewayCanonicalStatePayload>;
  buildCanonicalHistory: (sessionId: string) => Promise<GatewayCanonicalSessionBundle>;
  patchSession: (input: PatchSessionParams) => Promise<Record<string, unknown>>;
  listApprovals: (sessionId: string, limit?: number) => Promise<Record<string, unknown>>;
  resolveApproval: (input: ResolveApprovalParams) => Promise<Record<string, unknown>>;
  listArtifacts: (input: ListArtifactsParams) => Promise<Record<string, unknown>>;
  readArtifactDiff: (input: ReadArtifactDiffParams) => Promise<Record<string, unknown>>;
  previewMemoryRecall: (input: PreviewMemoryRecallParams) => Promise<Record<string, unknown>>;
  listMemorySources: (input: { sessionId: string }) => Promise<Record<string, unknown>>;
  getProductMode: () => Promise<Record<string, unknown>>;
  getModeEscalation: (input: GetModeEscalationParams) => Promise<Record<string, unknown>>;
  setProductMode: (input: SetProductModeParams) => Promise<Record<string, unknown>>;
  resolveModeEscalation: (input: ResolveModeEscalationParams) => Promise<Record<string, unknown>>;
  listCapabilities: () => Promise<Record<string, unknown>>;
  enableCapability: (input: EnableCapabilityParams) => Promise<Record<string, unknown>>;
  disableCapability: (input: DisableCapabilityParams) => Promise<Record<string, unknown>>;
  previewSelfmod: (input: PreviewSelfmodParams) => Promise<Record<string, unknown>>;
  applySelfmod: (input: ApplySelfmodParams) => Promise<Record<string, unknown>>;
  rollbackSelfmod: (input: RollbackSelfmodParams) => Promise<Record<string, unknown>>;
  /**
   * Generic slash-command bridge into the shared-surface boundary. Optional
   * per composition; missing dep replies with a typed error, never crashes.
   */
  executeSurfaceCommand?: (input: ExecuteSurfaceCommandParams) => Promise<Record<string, unknown>>;
  /**
   * Projects the active attempt's HTML document for Studio. Reading never
   * creates a session. Optional per composition; missing dep replies with a
   * typed error, never crashes.
   */
  readCanvasDocument?: (input: ReadCanvasDocumentParams) => Promise<Record<string, unknown>>;
  /**
   * Persists HTML content to the active attempt's HTML document. Optional per
   * composition; missing dep replies with a typed error.
   */
  writeCanvasDocument?: (input: WriteCanvasDocumentParams) => Promise<Record<string, unknown>>;
  /**
   * Generates a design attempt through the canonical language-model runtime
   * and returns the resulting document projection. The composition must supply
   * a strict generation service; this door has no synthetic fallback.
   */
  generateCanvasDocument?: (input: GenerateCanvasDocumentParams) => Promise<Record<string, unknown>>;
  /**
   * Renders a design export artifact through the export chain (P4 of the
   * design foundation). Optional per composition; missing dep replies with
   * a typed error, never crashes.
   */
  renderDesignExport?: (input: RenderDesignExportParams) => Promise<Record<string, unknown>>;
  /**
   * Answers the export chain's live format list (format, label, description)
   * so a surface renders its menu from the registry instead of a local copy.
   * Optional per composition; missing dep replies with a typed error.
   */
  listDesignExportFormats?: () => Promise<Record<string, unknown>>;
  /**
   * Lists every cataloged design connection with its live connected state,
   * for the connection cards. Optional per composition.
   */
  listDesignConnections?: () => Promise<Record<string, unknown>>;
  /**
   * Connects a design service by writing the operator's token through the
   * connectors service - the token goes straight to the runtime, never
   * through a model conversation. Optional per composition.
   */
  connectDesignExport?: (input: ConnectDesignExportParams) => Promise<Record<string, unknown>>;
  /** Removes a design connection's token. Optional per composition. */
  disconnectDesignExport?: (input: DisconnectDesignExportParams) => Promise<Record<string, unknown>>;
  abortChat: (input: AbortChatParams) => Promise<Record<string, unknown>>;
  readDesktopResources?: (input: {
    sessionId: string;
    preferCachedWithinMs?: number;
  }) => Promise<DesktopResourceSnapshot | null>;
  buildRuntime: (input: BuildRuntimeParams) => Promise<ZavorthGatewayRuntimeSnapshot>;
  processChatSend: (body: Record<string, unknown>) => Promise<Record<string, unknown>>;
  roomRouting?: GatewayRoomRoutingService;
  /**
   * Optional content-based router for `auto` rooms without an explicit
   * mention. Host composition supplies it; the default is the LLM-backed
   * router. Tests inject a deterministic one.
   */
  roomContentRouter?: GatewayRoomContentRouter;
  conversationService?: GatewayConversationService;
  realtimeService?: GatewayConversationRealtimeService;
  threadService?: GatewayThreadPinFollowService;
  conversationApprovalService?: GatewayConversationApprovalService;
  getAuthContext?: () => ConversationAuthContext;
  localOwnerMode?: boolean;
  spawnSession: (body: Record<string, unknown>) => Promise<Record<string, unknown>>;
  /** Bot Screen service accessor (composition-owned). Optional — missing replies with typed error. */
  getScreenService?: (sessionId?: string) => import('../../ecosystem/tool-runtime/tools/browser/ScreenService.js').IScreenService | null | undefined;
  /** Optional custom MCP control handler (for testing or scoped manifest overrides). */
  mcpControl?: import('./controlSocketMcpManage.js').GatewayMcpControlHandler;
  /** Optional custom OAuth control handler (for testing or scoped credential stores). */
  oauthControl?: import('./controlSocketOAuthManage.js').GatewayOAuthControlHandler;
  /** Optional custom Upload/Mail/Voice handler (for testing or custom adapters). */
  opsControl?: import('./controlSocketOpsManage.js').GatewayOpsControlHandler;
  /** Optional custom Cockpit parity handler (rewind, workboard, pairing, updates, meetings). */
  cockpitControl?: import('./controlSocketCockpitManage.js').GatewayCockpitControlHandler;
  /** Default Cockpit caller identity when not authenticated via per-device token. */
  cockpitControlCaller?: import('./cockpit/CockpitDeviceRegistryAdapter.js').CockpitCallerContext | null;
  /** Synchronizes canonical session messages into Cockpit branch DAG before rewind/branch RPCs. */
  syncCockpitTranscript?: (sessionId: string) => void;
  /** Verifies per-device token credentials for Gateway WebSocket upgrades and active calls. */
  verifyDeviceToken?: (params: {
    readonly deviceId: string;
    readonly token: string;
    readonly role: string;
    readonly scopes: readonly string[];
  }) =>
    | {
        readonly ok: true;
        readonly deviceId: string;
        readonly role: string;
        readonly scopes: readonly string[];
      }
    | {
        readonly ok: false;
        readonly reason: string;
      };
  /** Optional Codex workspace/grounding/synthesis handler (`codex.*` methods). */
  codexControl?: GatewayCodexControlHandlerLike;
  /** Lifecycle-owned store/cleanup callbacks closed on socket service shutdown. */
  conversationStore?: { close(): void };
  onShutdown?: () => void;
  getPersonasService?: () => import('../../../application/personas/PersonaService.js').PersonaService | null | undefined;
  getForgeService?: () => import('../../../application/personas/ForgeService.js').ForgeService | null | undefined;
  heartbeatIntervalMs?: number;
};

export type GatewayConnectionState = {
  sessionId: string;
  heartbeat: ReturnType<typeof setInterval> | null;
  unsubscribe: (() => void) | null;
  /** Control plane captured at connect so `hello` never rebuilds the runtime snapshot. */
  controlPlane: ZavorthGatewayRuntimeSnapshot['controlPlane'] | null;
  callerContext?: GatewayCallerAuthContext | null;
};

export type GatewayControlSocketSend = (payload: GatewayControlSocketEvent) => void;
export type GatewayControlSocketSendResponse = (id: string | null, result: unknown) => void;
export type GatewayControlSocketSendError = (
  id: string | null,
  code: string,
  message: string,
) => void;
