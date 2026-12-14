import { atom } from 'nanostores';
import type { BotGroupSummary, BotIsolationMode, BotSummary, ChatAttachment } from '@zavorth/ui';
import type {
  AgentSummary,
  AnnotateEvidenceSubmission,
  ConnectionState,
  ConversationSendWireParams,
  ConversationSendWireResult,
  GatewayClient,
  GroupRoutingPolicy,
  GroupSummary,
  RowId,
  RoomHistoryResult,
  RoomSendResult,
  SessionHistoryResult,
  SessionId,
  SessionRewindResult,
  SessionSendResult,
  SessionSummary,
} from '@zavorth/gateway-client-core';
import {
  IPC_CHANNELS,
  type FileTreeNode,
  type ProjectRecord,
  type ReadFileResult,
  type WorkspaceGetDiffPayload,
  type WorkspaceGetDiffResult,
  type WorkspaceReadFilePayload,
  type WorkspaceReadTreePayload,
} from '../contracts/IpcContracts.js';
import {
  BridgeUnavailableError,
  desktopBridge,
  type DesktopBridge,
} from '../bridge/DesktopBridge.js';
import { getRendererGatewayClient } from './RendererGatewayClient.js';
import type { RoomRulePatch } from './roomRules.js';
import { rendererLogger } from '../logging/rendererLogger.js';

/** Canonical surface connection status exposed to UI components. */
export type WorkspaceConnectionStatus = 'connected' | 'connecting' | 'reconnecting' | 'offline';

/** Global reactive connection status store synchronized by gateway lifecycle handlers. */
export const workspaceConnectionStatusStore = atom<WorkspaceConnectionStatus>('offline');

/** Maps raw transport connection states into honest operator-facing status values. */
export function mapConnectionState(state: ConnectionState): WorkspaceConnectionStatus {
  switch (state) {
    case 'connected':
      return 'connected';
    case 'connecting':
      return 'connecting';
    case 'reconnecting':
      return 'reconnecting';
    case 'disconnected':
    case 'failed':
      return 'offline';
  }
}

export interface CreateSessionRequest {
  readonly title: string;
  readonly kind?: 'chat' | 'room' | 'swarm';
  readonly profile?: string;
  readonly metadata?: Record<string, unknown>;
}

export interface SessionHistoryOptions {
  readonly limit?: number;
  readonly beforeRowId?: string;
  readonly afterRowId?: string;
}

export interface RewindSessionRequest {
  readonly sessionId: string;
  readonly targetRowId: string;
  readonly confirmTruncate: boolean;
}

export interface CreateGroupRequest {
  readonly name: string;
  readonly memberIds: readonly string[];
  readonly routing?: GroupRoutingPolicy;
}

export interface ResolveApprovalRequest {
  readonly approvalId: string;
  readonly decision: 'approve' | 'reject';
  readonly sessionId?: string;
  readonly scope?: string;
  readonly approvalCode?: string;
}

export interface WorkspaceWriteResult {
  readonly ok: boolean;
  readonly error?: string;
}

export interface WorkspaceRollbackResult {
  readonly ok: boolean;
  readonly restoredFrom?: 'git-head' | 'removed-untracked';
  readonly error?: string;
}

export interface ArtifactDownloadResult {
  readonly data: string;
  readonly mimeType: string;
  readonly encoding?: string;
  readonly url?: string;
}

/**
 * Dependency-inversion port decoupling renderer stores from concrete gateway
 * WebSocket/IPC clients and desktop bridge transports.
 */
export interface IWorkspaceGatewayPort {
  getConnectionStatus(): WorkspaceConnectionStatus;
  onConnectionStatusChange(listener: (status: WorkspaceConnectionStatus) => void): () => void;
  isLive(): boolean;

  listSessions(): Promise<readonly SessionSummary[]>;
  createSession(params: CreateSessionRequest): Promise<string>;
  deleteSession?(sessionId: string): Promise<void>;
  subscribeSession(sessionId: string): Promise<void>;
  getSessionHistory(sessionId: string, options?: SessionHistoryOptions): Promise<SessionHistoryResult>;
  sendSessionMessage(
    sessionId: string,
    content: string,
    attachments?: readonly ChatAttachment[],
    options?: {
      readonly webSearchEnabled?: boolean;
      readonly annotateEvidence?: AnnotateEvidenceSubmission;
    },
  ): Promise<SessionSendResult>;
  interruptSession(sessionId: string): Promise<void>;
  rewindSession(params: RewindSessionRequest): Promise<SessionRewindResult>;

  listAgents(): Promise<readonly BotSummary[]>;
  listGroups(): Promise<readonly BotGroupSummary[]>;
  createGroup(params: CreateGroupRequest): Promise<BotGroupSummary>;
  updateGroupRules(groupId: string, patch: RoomRulePatch): Promise<BotGroupSummary>;
  sendRoomMessage(
    groupId: string,
    content: string,
    attachments?: readonly ChatAttachment[],
  ): Promise<RoomSendResult>;
  sendConversationMessage(
    params: ConversationSendWireParams,
  ): Promise<ConversationSendWireResult>;
  loadRoomHistory(groupId: string): Promise<RoomHistoryResult | void>;

  listApprovals(sessionId?: string): Promise<readonly Record<string, unknown>[]>;
  resolveApproval(params: ResolveApprovalRequest): Promise<void>;

  listProjects(): Promise<readonly ProjectRecord[]>;
  readWorkspaceTree(rootPath?: string, maxDepth?: number): Promise<readonly FileTreeNode[]>;
  readWorkspaceFile(filePath: string, rootPath?: string): Promise<ReadFileResult>;
  writeWorkspaceFile(filePath: string, content: string, rootPath?: string): Promise<WorkspaceWriteResult>;
  getWorkspaceDiff(cwd?: string): Promise<WorkspaceGetDiffResult>;
  rollbackWorkspaceFile(filePath: string, cwd?: string): Promise<WorkspaceRollbackResult>;
  downloadArtifact?(artifactId: string): Promise<ArtifactDownloadResult | null>;
}

export interface WorkspaceGatewayAdapterDeps {
  readonly getClient?: () => GatewayClient | null;
  readonly bridge?: DesktopBridge;
}

function mapIsolationMode(mode: string): BotIsolationMode {
  switch (mode) {
    case 'temp-worktree':
    case 'docker':
    case 'wsl':
    case 'external-sandbox':
      return mode;
    default:
      return 'direct';
  }
}

export function mapAgentSummaryToBot(agent: AgentSummary): BotSummary {
  return {
    id: agent.id,
    name: agent.name,
    role: agent.role,
    avatar: 'sparkles',
    composition: 'specialist',
    isolationMode: mapIsolationMode(agent.isolationMode),
    presence: 'idle',
    modelPreference: agent.modelProfile ?? undefined,
    allowedTools: undefined,
    mandate: undefined,
    look: 'face',
    shape: 'diamond',
    group: undefined,
  };
}

export function mapGroupSummaryToBotGroup(group: GroupSummary): BotGroupSummary {
  return {
    id: group.id,
    title: group.name,
    memberIds: [...group.sessionIds],
    leaderId: group.leaderSessionId ?? undefined,
    routing: group.routing,
    isPinned: false,
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function parseTimestamp(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

/**
 * Normalizes the canonical session-list snapshot into the flat summary contract
 * the renderer consumes. The Gateway control socket returns `{ entries }`,
 * while the transport protocol types still describe `SessionSummary[]`.
 */
function normalizeSessionSummaries(value: unknown): readonly SessionSummary[] {
  if (Array.isArray(value)) return value as readonly SessionSummary[];
  const entries = asRecord(value)?.entries;
  if (!Array.isArray(entries)) return [];

  const now = Date.now();
  return entries.flatMap((entry) => {
    const item = asRecord(entry);
    if (!item) return [];
    const id =
      typeof item.id === 'string'
        ? item.id
        : typeof item.sessionId === 'string'
          ? item.sessionId
          : typeof item.chatId === 'string'
            ? item.chatId
            : '';
    if (!id) return [];
    const updatedAt = parseTimestamp(item.updatedAt, now);
    const createdAt = parseTimestamp(item.createdAt, updatedAt);
    const latestStatus = typeof item.latestStatus === 'string' ? item.latestStatus : '';
    return [{
      id: id as SessionId,
      title:
        typeof item.label === 'string' && item.label
          ? item.label
          : typeof item.title === 'string' && item.title
            ? item.title
            : id,
      kind: 'chat',
      status: latestStatus === 'active' || latestStatus === 'running' ? 'active' : 'idle',
      createdAt,
      updatedAt,
      messageCount: typeof item.taskCount === 'number' ? item.taskCount : 0,
      modelProfile: typeof item.modelProfile === 'string' ? item.modelProfile : null,
      workspace: typeof item.workspace === 'string' ? item.workspace : null,
      hasPendingPermissions: item.hasPendingPermissions === true,
    }];
  });
}

function formatErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

/** Creates a production adapter backed by RendererGatewayClient and DesktopBridge. */
export function createWorkspaceGatewayAdapter(
  deps: WorkspaceGatewayAdapterDeps = {},
): IWorkspaceGatewayPort {
  const resolveClient = deps.getClient ?? getRendererGatewayClient;
  const bridge = deps.bridge ?? desktopBridge;

  const requireClient = (): GatewayClient => {
    const client = resolveClient();
    if (!client) {
      throw new Error('Gateway client not initialized');
    }
    return client;
  };

  const requireBridge = (channel: string, operation: string): DesktopBridge => {
    if (!bridge.isElectron) {
      throw new BridgeUnavailableError(channel, operation);
    }
    return bridge;
  };

  return {
    getConnectionStatus(): WorkspaceConnectionStatus {
      const client = resolveClient();
      if (client) {
        return mapConnectionState(client.state);
      }
      return workspaceConnectionStatusStore.get();
    },

    onConnectionStatusChange(listener: (status: WorkspaceConnectionStatus) => void): () => void {
      return workspaceConnectionStatusStore.subscribe(listener);
    },

    isLive(): boolean {
      const client = resolveClient();
      return client !== null && client.state === 'connected';
    },

    async listSessions(): Promise<readonly SessionSummary[]> {
      const result = await requireClient().listSessions({});
      return normalizeSessionSummaries(result?.sessions);
    },

    async createSession(params: CreateSessionRequest): Promise<string> {
      const result = await requireClient().createSession({
        title: params.title,
        kind: params.kind ?? 'chat',
        profile: params.profile,
        metadata: params.metadata,
      });
      return result.sessionId;
    },

    async deleteSession(sessionId: string): Promise<void> {
      await requireClient().deleteSession(sessionId as SessionId);
    },

    async subscribeSession(sessionId: string): Promise<void> {
      await requireClient().subscribeSession({
        sessionId: sessionId as SessionId,
        replayMode: 'full',
      });
    },

    async getSessionHistory(
      sessionId: string,
      options?: SessionHistoryOptions,
    ): Promise<SessionHistoryResult> {
      return requireClient().getSessionHistory({
        sessionId: sessionId as SessionId,
        limit: options?.limit,
        beforeRowId: options?.beforeRowId as RowId | undefined,
        afterRowId: options?.afterRowId as RowId | undefined,
      });
    },

    async sendSessionMessage(
      sessionId: string,
      content: string,
      attachments?: readonly ChatAttachment[],
      options?: {
        readonly webSearchEnabled?: boolean;
        readonly annotateEvidence?: AnnotateEvidenceSubmission;
      },
    ): Promise<SessionSendResult> {
      return requireClient().sendMessage({
        sessionId: sessionId as SessionId,
        message: content,
        ...(attachments && attachments.length > 0 ? { attachments } : {}),
        ...(options?.webSearchEnabled !== undefined
          ? {
              metadata: { webSearchEnabled: options.webSearchEnabled },
              ...(options.webSearchEnabled ? { requestedTools: ['web_search'] } : {}),
            }
          : {}),
        ...(options?.annotateEvidence
          ? { annotate_evidence: options.annotateEvidence }
          : {}),
      });
    },

    async interruptSession(sessionId: string): Promise<void> {
      await requireClient().interruptSession({
        sessionId: sessionId as SessionId,
      });
    },

    async rewindSession(params: RewindSessionRequest): Promise<SessionRewindResult> {
      return requireClient().rewindSession({
        sessionId: params.sessionId as SessionId,
        targetRowId: params.targetRowId as RowId,
        confirmTruncate: params.confirmTruncate,
      });
    },

    async listAgents(): Promise<readonly BotSummary[]> {
      const result = await requireClient().listAgents({});
      return (result.agents ?? []).map(mapAgentSummaryToBot);
    },

    async listGroups(): Promise<readonly BotGroupSummary[]> {
      const result = await requireClient().listGroups({});
      return (result.groups ?? []).map(mapGroupSummaryToBotGroup);
    },

    async createGroup(params: CreateGroupRequest): Promise<BotGroupSummary> {
      const group = await requireClient().createGroup({
        name: params.name,
        sessionIds: params.memberIds as readonly SessionId[],
        routing: params.routing ?? 'everyone',
      });
      return mapGroupSummaryToBotGroup(group);
    },

    async updateGroupRules(groupId: string, patch: RoomRulePatch): Promise<BotGroupSummary> {
      const group = await requireClient().updateGroup({
        groupId: groupId as never,
        routing: patch.routing,
        leaderSessionId: patch.leaderSessionId as SessionId | null | undefined,
      });
      return mapGroupSummaryToBotGroup(group);
    },

    sendRoomMessage(
      groupId: string,
      content: string,
      attachments?: readonly ChatAttachment[],
    ): Promise<RoomSendResult> {
      return requireClient().sendRoomMessage({
        groupId: groupId as never,
        message: content,
        ...(attachments && attachments.length > 0 ? { attachments } : {}),
      });
    },

    sendConversationMessage(
      params: ConversationSendWireParams,
    ): Promise<ConversationSendWireResult> {
      return requireClient().sendConversationMessage(params);
    },

    async loadRoomHistory(groupId: string): Promise<RoomHistoryResult> {
      return requireClient().getRoomHistory({
        groupId: groupId as never,
        limit: 500,
      });
    },

    async listApprovals(sessionId?: string): Promise<readonly Record<string, unknown>[]> {
      const result = await requireClient().listApprovals({
        sessionId: sessionId as SessionId | undefined,
        limit: 50,
      });
      return result.pending ?? [];
    },

    async resolveApproval(params: ResolveApprovalRequest): Promise<void> {
      await requireClient().resolveApproval({
        approvalId: params.approvalId,
        decision: params.decision,
        ...(params.sessionId !== undefined ? { sessionId: params.sessionId as SessionId } : {}),
        ...(params.scope !== undefined ? { scope: params.scope } : {}),
        ...(params.approvalCode !== undefined ? { approvalCode: params.approvalCode } : {}),
      });
    },

    async listProjects(): Promise<readonly ProjectRecord[]> {
      if (!bridge.isElectron) return [];
      const result = await bridge.ipcInvoke<readonly ProjectRecord[]>(
        IPC_CHANNELS.WORKSPACE_LIST_PROJECTS,
      );
      return Array.isArray(result) ? result : [];
    },

    async readWorkspaceTree(rootPath?: string, maxDepth?: number): Promise<readonly FileTreeNode[]> {
      const activeBridge = requireBridge(IPC_CHANNELS.WORKSPACE_READ_TREE, 'readWorkspaceTree');
      const result = await activeBridge.ipcInvoke<readonly FileTreeNode[], WorkspaceReadTreePayload>(
        IPC_CHANNELS.WORKSPACE_READ_TREE,
        { rootPath, maxDepth },
      );
      return Array.isArray(result) ? result : [];
    },

    async readWorkspaceFile(filePath: string, rootPath?: string): Promise<ReadFileResult> {
      const activeBridge = requireBridge(IPC_CHANNELS.WORKSPACE_READ_FILE, 'readWorkspaceFile');
      const result = await activeBridge.ipcInvoke<ReadFileResult | null, WorkspaceReadFilePayload>(
        IPC_CHANNELS.WORKSPACE_READ_FILE,
        { filePath, rootPath },
      );
      if (!result) {
        throw new Error(`Unable to read workspace file: ${filePath}`);
      }
      return result;
    },

    async writeWorkspaceFile(
      filePath: string,
      content: string,
      rootPath?: string,
    ): Promise<WorkspaceWriteResult> {
      try {
        const activeBridge = requireBridge(IPC_CHANNELS.WORKSPACE_WRITE_FILE, 'writeWorkspaceFile');
        await activeBridge.workspaceWriteFile({ filePath, content, rootPath });
        return { ok: true };
      } catch (error) {
        return { ok: false, error: formatErrorMessage(error, 'Failed to save workspace file') };
      }
    },

    async getWorkspaceDiff(cwd?: string): Promise<WorkspaceGetDiffResult> {
      const activeBridge = requireBridge(IPC_CHANNELS.WORKSPACE_GET_DIFF, 'getWorkspaceDiff');
      const result = await activeBridge.ipcInvoke<WorkspaceGetDiffResult | null, WorkspaceGetDiffPayload>(
        IPC_CHANNELS.WORKSPACE_GET_DIFF,
        { cwd },
      );
      if (!result) {
        throw new Error('Failed to load workspace diff from desktop bridge');
      }
      return result;
    },

    async rollbackWorkspaceFile(filePath: string, cwd?: string): Promise<WorkspaceRollbackResult> {
      try {
        const activeBridge = requireBridge(IPC_CHANNELS.STUDIO_ROLLBACK, 'rollbackWorkspaceFile');
        const result = await activeBridge.studioRollback({ filePath, cwd });
        if (!result || !result.ok) {
          return {
            ok: false,
            error: result?.error ?? `Rollback failed for ${filePath}`,
          };
        }
        return {
          ok: true,
          restoredFrom: result.restoredFrom,
        };
      } catch (error) {
        return { ok: false, error: formatErrorMessage(error, 'Rollback failed') };
      }
    },

    async downloadArtifact(artifactId: string): Promise<ArtifactDownloadResult | null> {
      const normalizedId = artifactId.trim();
      if (!normalizedId) return null;

      const client = resolveClient();
      if (!client) return null;

      type ArtifactTransportClient = GatewayClient & {
        downloadArtifact?: (params: { readonly artifactId: string }) => Promise<unknown>;
        request?: (method: string, params: Record<string, unknown>) => Promise<unknown>;
        call?: (method: string, params: Record<string, unknown>) => Promise<unknown>;
      };

      const transportClient = client as ArtifactTransportClient;
      try {
        let rawResult: unknown = null;
        if (typeof transportClient.downloadArtifact === 'function') {
          rawResult = await transportClient.downloadArtifact({ artifactId: normalizedId });
        } else if (typeof transportClient.request === 'function') {
          rawResult = await transportClient.request('artifacts.download', {
            artifactId: normalizedId,
          });
        } else if (typeof transportClient.call === 'function') {
          rawResult = await transportClient.call('artifacts.download', {
            artifactId: normalizedId,
          });
        } else {
          return null;
        }

        if (!rawResult || typeof rawResult !== 'object' || Array.isArray(rawResult)) {
          return null;
        }

        const record = rawResult as Record<string, unknown>;
        const data = typeof record.data === 'string' ? record.data : '';
        const url = typeof record.url === 'string' ? record.url : undefined;
        if (!data && !url) return null;

        return {
          data,
          mimeType:
            typeof record.mimeType === 'string' && record.mimeType.trim()
              ? record.mimeType.trim()
              : 'application/octet-stream',
          ...(typeof record.encoding === 'string' && record.encoding.trim()
            ? { encoding: record.encoding.trim() }
            : {}),
          ...(url ? { url } : {}),
        };
      } catch (error) {
        rendererLogger.warn('[WorkspaceGatewayPort] Artifact download failed:', formatErrorMessage(error, 'Unknown error'));
        return null;
      }
    },
  };
}

const defaultAdapter: IWorkspaceGatewayPort = createWorkspaceGatewayAdapter();
let overridePortForTests: IWorkspaceGatewayPort | null = null;

/** Returns the active workspace gateway port (or the test override when installed). */
export function getWorkspaceGatewayPort(): IWorkspaceGatewayPort {
  return overridePortForTests ?? defaultAdapter;
}

/** Installs or clears a mock port during unit tests. */
export function setWorkspaceGatewayPortForTests(port: IWorkspaceGatewayPort | null): void {
  overridePortForTests = port;
}
