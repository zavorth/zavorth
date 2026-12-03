import { atom, computed } from 'nanostores';
import type { BotGroupSummary, BotSummary, ChatAttachment, SidebarTab } from '@zavorth/ui';
import { createTranslator, DICTIONARIES } from '@zavorth/ui';
import type { ClientId, ConversationId, OrgId, SessionSendResult } from '@zavorth/gateway-client-core';
import type {
  BackgroundTask,
  MessageDeliveryStatus,
  ProjectSortOrder,
  SessionEnvironment,
  SessionEnvironmentFilter,
  SessionGroupByMode,
  SessionSortOrder,
  SessionSource,
  SidebarDisplayFlags,
  SidebarFilterState,
  SubagentSession,
  ToolCallExecution,
  WorkspaceMessage,
  WorkspaceProject,
  WorkspaceSession,
} from './types.js';
import { ackSessionViewed, setTriageFilter, unreadSessionIdsStore } from './sessionUnreadStore.js';
import { desktopBridge } from '../bridge/DesktopBridge.js';
import { conversationMessageId } from '../conversation/ConversationRecordFactory.js';
import {
  flushWorkspaceMessagePersistence,
  forgetWorkspaceSessionPersistence,
  queueWorkspaceMessagePersistence,
} from '../conversation/SessionConversationPersistence.js';
import {
  CRON_IPC_CHANNELS,
  IPC_CHANNELS,
  type AgentExecutionStreamChunk,
  type CronBudgetOverview,
  type CronDeliveryTarget,
  type CronJob,
  type CronJobCreatePayload,
  type CronJobUpdates,
  type GatewayPromptDispatchPayload,
  type OpenDirectoryResult,
  type ProjectRecord,
  type RuntimeStateSnapshotPayload,
  type SavedMessageRecord,
  type SavedSessionRecord,
} from '../../../electron/bridge/IpcContracts.js';
import { isFeatureEnabled } from '../gateway/FeatureFlags.js';
import {
  chatMessagesStore,
  chatSessionIdStore,
  closeRoomChatSession,
  createGatewaySession as createRealGatewaySession,
  extractAndRegisterPrismWidgets,
  gatewayGroupsStore,
  botsStore as gatewayBotsStore,
  gatewaySessionsStore,
  loadApprovalsFromGateway,
  loadBotsFromGateway,
  loadSessionsFromGateway,
  openChatSession,
  openGroupChatSession,
  closeChatSession,
  resolveGatewayApproval,
  sendMessageToGateway,
} from '../gateway/GatewayStores.js';
import { getWorkspaceGatewayPort } from '../gateway/IWorkspaceGatewayPort.js';
import { roomSendFailureKey } from '../gateway/roomSendFailure.js';
import {
  rejectServerRequest,
  resolveApprovalServerRequest,
  resolveClarifyServerRequest,
  serverRequestsStore,
} from '../gateway/serverRequestsStore.js';
import { startReasoningTurn, finishReasoningTurn } from '../tokens/tokenomicsStore.js';
import { openSurface } from '../shell/SurfaceBus.js';
import {
  $activeSliceSessionId,
  $sessionSlices,
  createInitialSessionSlice,
  getSessionSlice,
  patchSessionSlice,
  publishSessionSlice,
  type SessionSliceState,
} from './sessionSliceStore.js';
import {
  resetSessionTelemetryAndLifecycle,
  rightRailOpenStore,
  rightRailTabStore,
} from '../shell/LayoutBus.js';
import { localeStore } from '../i18n/LocaleBus.js';
import {
  activeSessionIdStore,
  selectedConversationStore,
} from '../conversation/ConversationStore.js';
import { recordConversationHistoryPage } from '../conversation/ConversationHistoryStore.js';

export { activeSessionIdStore } from '../conversation/ConversationStore.js';

export interface ActiveModelConfig {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
}

const EMPTY_WORKSPACE_PROJECT: WorkspaceProject = {
  id: '',
  name: '',
  path: '',
  createdAt: 0,
};

/** Empty by default; real projects are loaded from the workspace backend. */
export const INITIAL_PROJECTS: readonly WorkspaceProject[] = [];
export const projectsStore = atom<readonly WorkspaceProject[]>(INITIAL_PROJECTS);
export const sessionsStore = atom<readonly WorkspaceSession[]>([]);
export const botSessionsStore = atom<readonly WorkspaceSession[]>([]);
export const selectedBotIdStore = atom<string | null>(null);

export function setSelectedBotId(botId: string | null): void {
  selectedBotIdStore.set(botId);
}

export const splitSessionIdStore = atom<string | null>(null);

export interface PickedElement {
  readonly id: string;
  readonly selector: string;
  readonly tag: string;
  readonly text: string;
  readonly summary: string;
}

export const pickedElementStore = atom<PickedElement | null>(null);

const STORAGE_KEY_GROUP_BY = 'zavorth.sidebar.group_by';
const STORAGE_KEY_SORT_CONVERSATIONS = 'zavorth.sidebar.sort_conversations';
const STORAGE_KEY_SORT_PROJECTS = 'zavorth.sidebar.sort_projects';
const STORAGE_KEY_CUSTOM_SESSION_ORDER = 'zavorth.sidebar.custom_session_order';
const STORAGE_KEY_CUSTOM_PROJECT_ORDER = 'zavorth.sidebar.custom_project_order';
const STORAGE_KEY_SIDEBAR_FILTERS = 'zavorth.sidebar.filters';
const STORAGE_KEY_DISPLAY_FLAGS = 'zavorth.sidebar.display_flags';
const STORAGE_KEY_AUTO_PIN = 'zavorth.sidebar.auto_pin';
const STORAGE_KEY_ARCHIVED_ONLY = 'zavorth.sidebar.archived_only';
const STORAGE_KEY_ARCHIVED_IDS = 'zavorth.session.archived_ids';

const DEFAULT_SIDEBAR_FILTERS: SidebarFilterState = {
  last7Days: false,
  automationsOnly: false,
  pluginsOnly: false,
  environment: 'all',
};

const DEFAULT_DISPLAY_FLAGS: SidebarDisplayFlags = {
  showWorktree: true,
  showDecorations: true,
};

function readStorageRaw(key: string): string | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorageJson(key: string, value: unknown): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Restricted storage environment
  }
}

function readStoredGroupBy(): SessionGroupByMode {
  const raw = readStorageRaw(STORAGE_KEY_GROUP_BY);
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (
        parsed === 'project' ||
        parsed === 'repo' ||
        parsed === 'environment' ||
        parsed === 'status' ||
        parsed === 'none'
      ) {
        return parsed;
      }
    } catch {
      // Ignore invalid JSON
    }
  }
  return 'project';
}

function readStoredSortOrder(): SessionSortOrder {
  const raw = readStorageRaw(STORAGE_KEY_SORT_CONVERSATIONS);
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed === 'updated' || parsed === 'last-prompt' || parsed === 'custom') {
        return parsed;
      }
    } catch {
      // Ignore invalid JSON
    }
  }
  return 'updated';
}

function readStoredProjectSortOrder(): ProjectSortOrder {
  const raw = readStorageRaw(STORAGE_KEY_SORT_PROJECTS);
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed === 'updated' || parsed === 'last-prompt' || parsed === 'custom') {
        return parsed;
      }
    } catch {
      // Ignore invalid JSON
    }
  }
  return 'updated';
}

function readStoredStringArray(key: string): readonly string[] {
  const raw = readStorageRaw(key);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')) {
      return parsed;
    }
  } catch {
    // Ignore invalid JSON
  }
  return [];
}

function readStoredBoolean(key: string, fallback: boolean): boolean {
  const raw = readStorageRaw(key);
  if (!raw) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'boolean') return parsed;
  } catch {
    // Ignore invalid JSON
  }
  return fallback;
}

function readStoredSidebarFilters(): SidebarFilterState {
  const raw = readStorageRaw(STORAGE_KEY_SIDEBAR_FILTERS);
  if (!raw) return DEFAULT_SIDEBAR_FILTERS;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      const env = record.environment;
      return {
        last7Days: record.last7Days === true,
        automationsOnly: record.automationsOnly === true,
        pluginsOnly: record.pluginsOnly === true,
        environment: env === 'local' || env === 'remote' ? env : 'all',
      };
    }
  } catch {
    // Ignore invalid JSON
  }
  return DEFAULT_SIDEBAR_FILTERS;
}

function readStoredDisplayFlags(): SidebarDisplayFlags {
  const raw = readStorageRaw(STORAGE_KEY_DISPLAY_FLAGS);
  if (!raw) return DEFAULT_DISPLAY_FLAGS;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      return {
        showWorktree: typeof record.showWorktree === 'boolean' ? record.showWorktree : true,
        showDecorations: typeof record.showDecorations === 'boolean' ? record.showDecorations : true,
      };
    }
  } catch {
    // Ignore invalid JSON
  }
  return DEFAULT_DISPLAY_FLAGS;
}

export const groupByStore = atom<SessionGroupByMode>(readStoredGroupBy());
export const sortOrderStore = atom<SessionSortOrder>(readStoredSortOrder());
export const projectSortOrderStore = atom<ProjectSortOrder>(readStoredProjectSortOrder());
export const customSessionOrderStore = atom<readonly string[]>(
  readStoredStringArray(STORAGE_KEY_CUSTOM_SESSION_ORDER),
);
export const customProjectOrderStore = atom<readonly string[]>(
  readStoredStringArray(STORAGE_KEY_CUSTOM_PROJECT_ORDER),
);
export const sidebarFiltersStore = atom<SidebarFilterState>(readStoredSidebarFilters());
export const displayFlagsStore = atom<SidebarDisplayFlags>(readStoredDisplayFlags());
export const autoPinStore = atom<boolean>(readStoredBoolean(STORAGE_KEY_AUTO_PIN, false));
export const showArchivedOnlyStore = atom<boolean>(readStoredBoolean(STORAGE_KEY_ARCHIVED_ONLY, false));
export const archivedSessionIdsStore = atom<readonly string[]>(readStoredStringArray(STORAGE_KEY_ARCHIVED_IDS));

export function getActiveSession(): WorkspaceSession | undefined {
  const activeId = activeSessionIdStore.get();
  return (
    sessionsStore.get().find((s) => s.id === activeId) ??
    botSessionsStore.get().find((s) => s.id === activeId)
  );
}

export function getSplitSession(): WorkspaceSession | undefined {
  const splitId = splitSessionIdStore.get();
  if (!splitId) return undefined;
  return (
    sessionsStore.get().find((s) => s.id === splitId) ??
    botSessionsStore.get().find((s) => s.id === splitId)
  );
}

export function setActiveSession(id: string): void {
  if (activeSessionIdStore.get() !== id) {
    resetSessionTelemetryAndLifecycle();
  }
  closeRoomChatSession();
  activeSessionIdStore.set(id);
  $activeSliceSessionId.set(id || null);
  if (!id) {
    closeChatSession();
    return;
  }

  const group = gatewayGroupsStore.get().find((candidate) => candidate.id === id);
  if (group) {
    openGroupChatSession(group.id, group.memberIds);
    return;
  }
  if (isFeatureEnabled('FEAT_REAL_CHAT') || getWorkspaceGatewayPort().isLive()) {
    openChatSession(id);
  }
}

export function setSplitSession(id: string | null): void {
  splitSessionIdStore.set(id);
}

export function closeSplitSession(): void {
  splitSessionIdStore.set(null);
}

export function attachPickedElement(element: PickedElement | null): void {
  pickedElementStore.set(element);
}

function computeLastPromptAt(messages: readonly WorkspaceMessage[]): number | undefined {
  let latest = 0;
  for (const msg of messages) {
    if (msg.role === 'user' && msg.timestamp > latest) {
      latest = msg.timestamp;
    }
  }
  return latest > 0 ? latest : undefined;
}

function resolveWorkspaceName(projectId?: string): string | undefined {
  if (!projectId) return undefined;
  return projectsStore.get().find((project) => project.id === projectId)?.name;
}

function parseSavedMessageMetadata(message: SavedMessageRecord): Partial<WorkspaceMessage> {
  try {
    const parsed: unknown = message.metadataJson
      ? JSON.parse(message.metadataJson)
      : message.toolCallsJson
        ? { toolCalls: JSON.parse(message.toolCallsJson) }
        : {};
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? parsed as Partial<WorkspaceMessage>
      : {};
  } catch (error: unknown) {
    console.warn(`[SessionBus] Failed to parse metadata for message "${message.id}":`, error);
    return {};
  }
}

function recordSavedSessionHistory(records: readonly SavedSessionRecord[]): void {
  for (const record of records) {
    const oldest = record.messages[0];
    recordConversationHistoryPage(
      { orgId: record.orgId as OrgId, id: record.id as ConversationId },
      record.history ?? {
        hasMore: record.messages.length >= 1_000,
        nextBefore: oldest ? { createdAt: oldest.timestamp, id: oldest.id } : null,
      },
    );
  }
}

function mapRecordToSession(record: SavedSessionRecord): WorkspaceSession {
  const messages = record.messages.map((message): WorkspaceMessage => {
    const metadata = parseSavedMessageMetadata(message);
    return {
      ...metadata,
      id: message.id,
      role: message.role,
      content: message.content,
      timestamp: message.timestamp,
      thoughts: message.thoughts ?? metadata.thoughts,
      toolCalls: metadata.toolCalls,
    };
  });
  return {
    id: record.id,
    title: record.title,
    isPinned: record.isPinned,
    workspaceId: record.projectId,
    workspaceName: resolveWorkspaceName(record.projectId),
    statusIndicator: record.isPinned ? 'none' : 'blue',
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    lastPromptAt: computeLastPromptAt(messages),
    cwd: record.cwd,
    isArchived: archivedSessionIdsStore.get().includes(record.id),
    messages,
    subagents: [],
    activeTasks: [],
  };
}

function syncSessionToSlice(session: WorkspaceSession): void {
  const existing = getSessionSlice(session.id);
  if (!existing) {
    publishSessionSlice(session.id, {
      ...createInitialSessionSlice(session.id, { title: session.title }),
      storedSessionId: session.id,
      messages: session.messages,
      subagents: session.subagents,
      activeTasks: session.activeTasks,
      updatedAt: session.updatedAt,
    });
    return;
  }
  patchSessionSlice(session.id, {
    title: session.title,
    messages: session.messages,
    subagents: session.subagents,
    activeTasks: session.activeTasks,
  });
}

function mergeSliceUpdatesIntoSessions(slices: Readonly<Record<string, SessionSliceState>>): void {
  const currentSessions = sessionsStore.get();
  const autoPinEnabled = autoPinStore.get();
  let sessionsChanged = false;
  const sessionsToAutoPin: string[] = [];
  const nextSessions = currentSessions.map((session) => {
    const slice = slices[session.id];
    if (!slice || slice.updatedAt <= session.updatedAt) return session;
    sessionsChanged = true;
    const nextMessages = slice.messages.length > 0 ? slice.messages : session.messages;
    const lastMessage = nextMessages[nextMessages.length - 1];
    const shouldAutoPin =
      autoPinEnabled &&
      !session.isPinned &&
      !session.isArchived &&
      (slice.busy || (lastMessage?.role === 'assistant' && slice.messages.length > session.messages.length));
    if (shouldAutoPin) {
      sessionsToAutoPin.push(session.id);
    }
    return {
      ...session,
      title: slice.title || session.title,
      isPinned: shouldAutoPin ? true : session.isPinned,
      messages: nextMessages,
      lastPromptAt: computeLastPromptAt(nextMessages) ?? session.lastPromptAt,
      cwd: slice.cwd || session.cwd,
      subagents: slice.subagents,
      activeTasks: slice.activeTasks,
      statusIndicator: slice.busy ? ('blue' as const) : ('none' as const),
      updatedAt: slice.updatedAt,
    };
  });
  if (sessionsChanged) {
    sessionsStore.set(nextSessions);
  }
  if (sessionsToAutoPin.length > 0 && desktopBridge.isElectron) {
    for (const id of sessionsToAutoPin) {
      void desktopBridge.sessionUpdateMeta({ sessionId: id, isPinned: true });
    }
  }

  const currentBotSessions = botSessionsStore.get();
  let botsChanged = false;
  const nextBotSessions = currentBotSessions.map((session) => {
    const slice = slices[session.id];
    if (!slice || slice.updatedAt <= session.updatedAt) return session;
    botsChanged = true;
    const nextMessages = slice.messages.length > 0 ? slice.messages : session.messages;
    return {
      ...session,
      title: slice.title || session.title,
      messages: nextMessages,
      lastPromptAt: computeLastPromptAt(nextMessages) ?? session.lastPromptAt,
      cwd: slice.cwd || session.cwd,
      subagents: slice.subagents,
      activeTasks: slice.activeTasks,
      statusIndicator: slice.busy ? ('blue' as const) : ('none' as const),
      updatedAt: slice.updatedAt,
    };
  });
  if (botsChanged) {
    botSessionsStore.set(nextBotSessions);
  }
}

$sessionSlices.subscribe((slices) => {
  mergeSliceUpdatesIntoSessions(slices);
});

let gatewaySessionsUnsubscribe: (() => void) | null = null;

function mapGatewaySessionsWithCache(
  summaries: ReturnType<typeof gatewaySessionsStore.get>,
  records: readonly SavedSessionRecord[],
): WorkspaceSession[] {
  const archivedIds = archivedSessionIdsStore.get();
  const knownProjects = projectsStore.get();
  const cached = new Map(records.map((record) => [record.id, record]));
  const existingById = new Map(sessionsStore.get().map((item) => [item.id, item]));

  return summaries.map((summary): WorkspaceSession => {
    const prior = existingById.get(summary.id);
    const record = cached.get(summary.id);
    const workspaceHint = summary.workspace ?? undefined;
    const matchedProject = workspaceHint
      ? knownProjects.find((project) => project.id === workspaceHint || project.path === workspaceHint)
      : undefined;
    const messages = prior?.messages.length
      ? prior.messages
      : record
        ? mapRecordToSession(record).messages
        : prior?.messages ?? [];
    const workspaceId = prior?.workspaceId ?? record?.projectId ?? matchedProject?.id;
    return {
      id: summary.id,
      title: summary.title || prior?.title || record?.title || 'Session',
      isPinned: prior?.isPinned ?? record?.isPinned ?? false,
      workspaceId,
      workspaceName: prior?.workspaceName ?? resolveWorkspaceName(workspaceId) ?? matchedProject?.name,
      botId: prior?.botId ?? summary.agentId,
      statusIndicator: summary.status === 'active' ? 'blue' : 'none',
      createdAt: summary.createdAt,
      updatedAt: summary.updatedAt,
      lastPromptAt: prior?.lastPromptAt ?? computeLastPromptAt(messages),
      cwd: prior?.cwd ?? record?.cwd ?? workspaceHint,
      repoName: prior?.repoName,
      worktreeBranch: prior?.worktreeBranch,
      environment: prior?.environment,
      source: prior?.source,
      isArchived: summary.status === 'archived' || archivedIds.includes(summary.id),
      messages,
      subagents: prior?.subagents ?? [],
      activeTasks: prior?.activeTasks ?? [],
    };
  });
}

function selectAvailableSession(sessions: readonly WorkspaceSession[]): void {
  const activeId = activeSessionIdStore.get();
  const isRoom = selectedConversationStore.get()?.kind === 'channel';
  const isBot = botSessionsStore.get().some((session) => session.id === activeId);
  if (isRoom || isBot || sessions.some((session) => session.id === activeId)) return;

  const fallback = sessions.find((session) => !session.isArchived) ?? sessions[0];
  if (fallback) {
    setActiveSession(fallback.id);
    return;
  }
  activeSessionIdStore.set('');
  $activeSliceSessionId.set(null);
}

function applyGatewaySessions(records: readonly SavedSessionRecord[]): void {
  const mappedSessions = mapGatewaySessionsWithCache(gatewaySessionsStore.get(), records);
  sessionsStore.set(mappedSessions);
  for (const session of mappedSessions) {
    syncSessionToSlice(session);
  }
  selectAvailableSession(mappedSessions);
}

/** Loads canonical gateway sessions and local SQLite cache into unified session state. */
export async function initializeSessionsFromDatabase(): Promise<void> {
  const archivedIds = archivedSessionIdsStore.get();

  if (isFeatureEnabled('FEAT_REAL_SESSIONS') || getWorkspaceGatewayPort().isLive()) {
    const [records] = await Promise.all([
      desktopBridge.sessionListAll(),
      loadSessionsFromGateway(),
    ]);
    recordSavedSessionHistory(records);
    applyGatewaySessions(records);
    if (!gatewaySessionsUnsubscribe) {
      gatewaySessionsUnsubscribe = gatewaySessionsStore.listen(() => {
        applyGatewaySessions(records);
      });
    }
    return;
  }

  try {
    const [records, gatewaySessions] = await Promise.all([
      desktopBridge.sessionListAll(),
      desktopBridge.sessionGatewayList(),
    ]);
    recordSavedSessionHistory(records);
    const cached = new Map(records.map((record) => [record.id, record]));
    const existingById = new Map(sessionsStore.get().map((item) => [item.id, item]));
    const sessions = gatewaySessions.map((summary): WorkspaceSession => {
      const record = cached.get(summary.key);
      const prior = existingById.get(summary.key);
      const mappedMessages = record ? mapRecordToSession(record).messages : prior?.messages ?? [];
      const workspaceId = record?.projectId ?? prior?.workspaceId;
      return {
        id: summary.key,
        title: summary.title || record?.title || 'Session',
        isPinned: record?.isPinned ?? prior?.isPinned ?? false,
        workspaceId,
        workspaceName: resolveWorkspaceName(workspaceId) ?? prior?.workspaceName,
        botId: prior?.botId,
        statusIndicator: summary.running ? 'blue' : 'none',
        createdAt: summary.createdAt,
        updatedAt: summary.updatedAt,
        lastPromptAt: computeLastPromptAt(mappedMessages) ?? prior?.lastPromptAt,
        cwd: record?.cwd ?? prior?.cwd,
        repoName: prior?.repoName,
        worktreeBranch: prior?.worktreeBranch,
        environment: prior?.environment,
        source: prior?.source,
        isArchived: archivedIds.includes(summary.key),
        messages: mappedMessages,
        subagents: prior?.subagents ?? [],
        activeTasks: prior?.activeTasks ?? [],
      };
    });
    sessionsStore.set(sessions);
    for (const session of sessions) {
      syncSessionToSlice(session);
    }
    selectAvailableSession(sessions);
  } catch (err) {
    console.warn('[SessionBus] Failed to load gateway sessions:', err);
  }
}

export function renameSession(id: string, newTitle: string): void {
  const current = sessionsStore.get();
  let updatedSession: WorkspaceSession | null = null;
  sessionsStore.set(
    current.map((session) => {
      if (session.id !== id) return session;
      updatedSession = {
        ...session,
        title: newTitle,
        updatedAt: Date.now(),
      };
      return updatedSession;
    }),
  );
  if (updatedSession) {
    patchSessionSlice(id, { title: newTitle });
    if (desktopBridge.isElectron) {
      void desktopBridge.sessionUpdateMeta({ sessionId: id, title: newTitle });
    }
  }
}

export function deleteSession(id: string): void {
  const current = sessionsStore.get();
  const next = current.filter((s) => s.id !== id);
  sessionsStore.set(next);
  if (activeSessionIdStore.get() === id) {
    const nextId = next[0]?.id ?? '';
    activeSessionIdStore.set(nextId);
    $activeSliceSessionId.set(nextId || null);
  }
  forgetWorkspaceSessionPersistence(id);
  if (desktopBridge.isElectron) {
    void desktopBridge.sessionDelete(id);
  }
}

// =============================================================================
// BOTS & MULTI-AGENT GROUPS (Gateway Unified, Zero Hardcoded Defaults)
// =============================================================================

/** Empty by default; real agents are loaded from the gateway or local user configuration. */
export const INITIAL_BOTS: readonly BotSummary[] = [];
export const legacyBotsStore = atom<readonly BotSummary[]>(INITIAL_BOTS);

export const botsStore = computed(
  [legacyBotsStore, gatewayBotsStore],
  (legacy: readonly BotSummary[], gateway: readonly BotSummary[]): readonly BotSummary[] => {
    if (isFeatureEnabled('FEAT_REAL_BOTS') || getWorkspaceGatewayPort().isLive() || gateway.length > 0) {
      return gateway;
    }
    return legacy;
  },
);

export const activeSidebarTabStore = atom<SidebarTab>('sessions');

export function setSidebarTab(tab: SidebarTab): void {
  activeSidebarTabStore.set(tab);
}

export async function loadBots(): Promise<void> {
  if (isFeatureEnabled('FEAT_REAL_BOTS') || getWorkspaceGatewayPort().isLive()) {
    await loadBotsFromGateway();
  }
}

function botIdentityMessage(bot: BotSummary): string {
  const locale = localeStore.get();
  const translate = createTranslator(locale, DICTIONARIES[locale]);
  const roleText = bot.mandate || bot.role;
  return [
    translate('bots.chat.greeting', { name: bot.name }),
    roleText ? `${roleText}.` : null,
    translate('bots.chat.howCanIHelp'),
  ].filter((part): part is string => part !== null).join('\n\n');
}

export function ensureBotSession(botId: string): string {
  const existing = botSessionsStore.get().find((session) => session.botId === botId);
  if (existing) return existing.id;

  const bot = botsStore.get().find((entry) => entry.id === botId);
  if (!bot) throw new Error(`Unknown agent: ${botId}`);

  const sessionId = `bot-session-${bot.id}`;
  const now = Date.now();
  const session: WorkspaceSession = {
    id: sessionId,
    title: bot.name,
    isPinned: false,
    workspaceId: 'bots',
    workspaceName: bot.name,
    botId: bot.id,
    statusIndicator: 'blue',
    createdAt: now,
    updatedAt: now,
    messages: [
      {
        id: `bot-intro-${now}`,
        role: 'assistant',
        content: botIdentityMessage(bot),
        timestamp: now,
      },
    ],
    subagents: [],
    activeTasks: [],
  };

  botSessionsStore.set([session, ...botSessionsStore.get()]);
  syncSessionToSlice(session);
  return sessionId;
}

export const editingBotStore = atom<BotSummary | null>(null);

export function openBotEditor(bot: BotSummary): void {
  editingBotStore.set(bot);
  openSurface('bots');
}

export function openBotCreator(): void {
  editingBotStore.set(null);
  openSurface('bots');
}

function resolveProviderName(preference: string): string {
  const lower = preference.toLowerCase();
  if (lower.includes('deepseek')) return 'DeepSeek';
  if (lower.includes('gemini')) return 'Google';
  if (lower.includes('gpt')) return 'OpenAI';
  if (lower.includes('claude')) return 'Anthropic';
  return 'Gateway';
}

export function syncModelForBot(bot: BotSummary): void {
  if (!bot.modelPreference) return;
  const pref = bot.modelPreference;
  selectedModelStore.set({
    id: pref.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name: pref,
    provider: resolveProviderName(pref),
  });
}

export function spawnBotSession(botId: string): string {
  closeRoomChatSession();
  selectedBotIdStore.set(botId);
  const sessionId = ensureBotSession(botId);
  activeSessionIdStore.set(sessionId);
  $activeSliceSessionId.set(sessionId);
  const bot = botsStore.get().find((b) => b.id === botId);
  if (bot) {
    syncModelForBot(bot);
  }
  return sessionId;
}

/** Empty by default; groups come from the gateway or explicit user creation. */
export const INITIAL_BOT_GROUPS: readonly BotGroupSummary[] = [];
export const localGroupsStore = atom<readonly BotGroupSummary[]>(INITIAL_BOT_GROUPS);

export const botGroupsStore = computed(
  [localGroupsStore, gatewayGroupsStore],
  (
    local: readonly BotGroupSummary[],
    gateway: readonly BotGroupSummary[],
  ): readonly BotGroupSummary[] => {
    if (isFeatureEnabled('FEAT_REAL_BOTS') || getWorkspaceGatewayPort().isLive() || gateway.length > 0) {
      return gateway;
    }
    return local;
  },
);

export const selectedGroupIdStore = atom<string | null>(null);
export const pinnedBotIdsStore = atom<readonly string[]>([]);

export function togglePinBot(id: string): void {
  const current = pinnedBotIdsStore.get();
  if (current.includes(id)) {
    pinnedBotIdsStore.set(current.filter((item) => item !== id));
  } else {
    pinnedBotIdsStore.set([...current, id]);
  }
}

export function ensureBotGroupSession(group: BotGroupSummary): string {
  // A gateway room is addressed by its own id, never by a synthetic member
  // session. Creating a placeholder session here would invent a transcript the
  // host never wrote.
  if (isFeatureEnabled('FEAT_REAL_BOTS')) return group.id;

  const sessionId = group.sessionId ?? `bot-group-${group.id}`;
  const existing = botSessionsStore.get().find((session) => session.id === sessionId);
  if (existing) return existing.id;

  const now = Date.now();
  const session: WorkspaceSession = {
    id: sessionId,
    title: group.title,
    isPinned: Boolean(group.isPinned),
    workspaceId: 'group',
    workspaceName: group.title,
    botId: group.leaderId ?? '',
    statusIndicator: 'green',
    createdAt: now,
    updatedAt: now,
    messages: [],
    subagents: [],
    activeTasks: [],
  };

  botSessionsStore.set([session, ...botSessionsStore.get()]);
  syncSessionToSlice(session);
  return sessionId;
}

export function spawnBotGroupSession(groupId: string): string {
  closeRoomChatSession();
  selectedGroupIdStore.set(groupId);
  selectedBotIdStore.set(null);
  const group = botGroupsStore.get().find((g) => g.id === groupId);
  if (!group) throw new Error(`Unknown bot group: ${groupId}`);
  if (isFeatureEnabled('FEAT_REAL_BOTS')) {
    openGroupChatSession(group.id, group.memberIds);
    activeSessionIdStore.set(group.id);
    $activeSliceSessionId.set(group.id);
    return group.id;
  }
  const sessionId = ensureBotGroupSession(group);
  activeSessionIdStore.set(sessionId);
  $activeSliceSessionId.set(sessionId);
  return sessionId;
}

export function createBotGroup(title: string, memberIds: string[], leaderId?: string): BotGroupSummary {
  const groupId =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || `group-${Date.now().toString(36)}`;
  const sessionId = `bot-group-${groupId}`;
  const newGroup: BotGroupSummary = {
    id: groupId,
    title,
    memberIds,
    leaderId: leaderId || memberIds[0],
    sessionId,
    description: `${memberIds.length} agents coordinating`,
  };

  localGroupsStore.set([newGroup, ...localGroupsStore.get()]);
  ensureBotGroupSession(newGroup);
  return newGroup;
}

export interface ZavorthBotsWindowApi {
  readonly createBot: (bot: BotSummary) => BotSummary;
  readonly createGroup: (title: string, memberIds: string[], leaderId?: string) => BotGroupSummary;
  readonly listBots: () => readonly BotSummary[];
  readonly listGroups: () => readonly BotGroupSummary[];
}

interface WindowWithZavorthBotsApi extends Window {
  zavorthBotsApi?: ZavorthBotsWindowApi;
}

if (typeof window !== 'undefined') {
  const typedWindow = window as WindowWithZavorthBotsApi;
  typedWindow.zavorthBotsApi = {
    createBot: (bot: BotSummary) => {
      saveBot(bot);
      return bot;
    },
    createGroup: (title: string, memberIds: string[], leaderId?: string) =>
      createBotGroup(title, memberIds, leaderId),
    listBots: () => botsStore.get(),
    listGroups: () => botGroupsStore.get(),
  };
}

export function addBotToSwarm(botId: string): void {
  const bot = botsStore.get().find((b) => b.id === botId);
  if (!bot) return;

  const activeId = activeSessionIdStore.get();
  if (!activeId) return;

  const subagent: SubagentSession = {
    id: `subagent-${bot.id}-${Date.now()}`,
    parentSessionId: activeId,
    name: bot.name,
    role: bot.role,
    status: 'running',
    unreadCount: 0,
    branchName:
      bot.isolationMode === 'temp-worktree'
        ? `agent/${bot.id}-${Date.now().toString(36)}`
        : undefined,
  };

  patchSession(activeId, (session) => ({
    ...session,
    subagents: [...session.subagents, subagent],
    updatedAt: Date.now(),
  }));
}

export function saveBot(bot: BotSummary): void {
  const current = legacyBotsStore.get();
  const exists = current.some((b) => b.id === bot.id);
  if (exists) {
    legacyBotsStore.set(current.map((b) => (b.id === bot.id ? bot : b)));
    botSessionsStore.set(
      botSessionsStore.get().map((s) =>
        s.botId === bot.id
          ? {
              ...s,
              title: bot.name,
              workspaceName: bot.name,
              updatedAt: Date.now(),
            }
          : s,
      ),
    );
  } else {
    legacyBotsStore.set([bot, ...current]);
  }
}

export function deleteBot(botId: string): void {
  legacyBotsStore.set(legacyBotsStore.get().filter((b) => b.id !== botId));
}

export const pendingTerminalCwdStore = atom<string | null>(null);

export function openProjectInTerminal(projectPath: string): void {
  pendingTerminalCwdStore.set(projectPath);
  rightRailTabStore.set('terminal');
  rightRailOpenStore.set(true);
}

export function openProjectInExplorer(projectPath: string): void {
  void desktopBridge.sendIpc(IPC_CHANNELS.WORKSPACE_OPEN_EXPLORER, { path: projectPath });
}

export function togglePinSession(id: string): void {
  let nextPinned: boolean | null = null;
  sessionsStore.set(
    sessionsStore.get().map((session) => {
      if (session.id !== id) return session;
      nextPinned = !session.isPinned;
      return {
        ...session,
        isPinned: nextPinned,
      };
    }),
  );
  if (nextPinned !== null && desktopBridge.isElectron) {
    void desktopBridge.sessionUpdateMeta({ sessionId: id, isPinned: nextPinned });
  }
}

export function addMessageToActiveSession(message: WorkspaceMessage): void {
  const activeId = activeSessionIdStore.get();
  if (!activeId) return;
  appendMessageToSession(activeId, message);
}

async function createSessionViaGatewayOrBridge(title: string): Promise<string> {
  const port = getWorkspaceGatewayPort();
  if (port.isLive() || isFeatureEnabled('FEAT_REAL_SESSIONS')) {
    return createRealGatewaySession(title);
  }

  const model = selectedModelStore.get();
  const result = await desktopBridge.sessionGatewayCreate({
    title,
    ...(model.id ? { model: model.id } : {}),
    ...(effortLevelStore.get() ? { thinkingLevel: effortLevelStore.get() } : {}),
    ...(permissionModeStore.get() ? { permissionMode: permissionModeStore.get() } : {}),
  });
  if (!result.key) {
    throw new Error('The gateway created no session.');
  }
  return result.key;
}

export async function createNewSession(title = 'New Session'): Promise<string> {
  const key = await createSessionViaGatewayOrBridge(title);
  const newSession: WorkspaceSession = {
    id: key,
    title,
    isPinned: false,
    statusIndicator: 'none',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [],
    subagents: [],
    activeTasks: [],
  };
  sessionsStore.set([newSession, ...sessionsStore.get()]);
  activeSessionIdStore.set(key);
  $activeSliceSessionId.set(key);
  syncSessionToSlice(newSession);
  return key;
}

export async function createNewSessionInWorkspace(
  workspaceId: string,
  workspaceName: string,
  title?: string,
): Promise<string> {
  const sessionTitle = title || `Task in ${workspaceName}`;
  const key = await createSessionViaGatewayOrBridge(sessionTitle);
  const project = projectsStore.get().find((p) => p.id === workspaceId);
  const newSession: WorkspaceSession = {
    id: key,
    title: sessionTitle,
    isPinned: false,
    workspaceId,
    workspaceName,
    cwd: project?.path,
    statusIndicator: 'blue',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [],
    subagents: [],
    activeTasks: [],
  };
  sessionsStore.set([newSession, ...sessionsStore.get()]);
  activeSessionIdStore.set(key);
  $activeSliceSessionId.set(key);
  syncSessionToSlice(newSession);
  return key;
}

export async function addWorkspaceProject(
  name: string,
  projectPath: string,
): Promise<WorkspaceProject> {
  const newProject: WorkspaceProject = {
    id: `proj-${Date.now()}`,
    name,
    path: projectPath,
    createdAt: Date.now(),
  };

  projectsStore.set([newProject, ...projectsStore.get()]);
  if (!activeWorkspaceStore.get().path) {
    activeWorkspaceStore.set(newProject);
  }

  try {
    await desktopBridge.sendIpc(IPC_CHANNELS.WORKSPACE_ADD_PROJECT, { name, path: projectPath });
  } catch (err) {
    console.error('[SessionBus] Failed to persist project via IPC:', err);
  }

  await createNewSessionInWorkspace(newProject.id, newProject.name, `Work in ${newProject.name}`);
  return newProject;
}

export async function deleteWorkspaceProject(id: string): Promise<void> {
  const remaining = projectsStore.get().filter((p) => p.id !== id);
  projectsStore.set(remaining);
  if (activeWorkspaceStore.get().id === id) {
    activeWorkspaceStore.set(remaining[0] ?? EMPTY_WORKSPACE_PROJECT);
  }
  sessionsStore.set(
    sessionsStore.get().map((s) =>
      s.workspaceId === id ? { ...s, workspaceId: undefined, workspaceName: undefined } : s,
    ),
  );

  try {
    await desktopBridge.sendIpc(IPC_CHANNELS.WORKSPACE_DELETE_PROJECT, { id });
  } catch (err) {
    console.error('[SessionBus] Failed to delete project via IPC:', err);
  }
}

export function copyProjectNameToClipboard(name: string): void {
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    void navigator.clipboard.writeText(name);
  }
}

export async function openWorkspaceInExplorer(folderPath: string): Promise<boolean> {
  try {
    return await desktopBridge.sendIpc<boolean>(IPC_CHANNELS.WORKSPACE_OPEN_EXPLORER, {
      path: folderPath,
    });
  } catch (err) {
    console.error('[SessionBus] Failed to open workspace in explorer:', err);
    return false;
  }
}

export async function promptOpenProjectFolder(title?: string): Promise<WorkspaceProject | null> {
  try {
    const result = await desktopBridge.sendIpc<OpenDirectoryResult>(
      IPC_CHANNELS.WORKSPACE_OPEN_DIALOG,
      title ? { title } : undefined,
    );
    if (!result || result.canceled || !result.path) {
      return null;
    }
    const name = result.name || result.path.split(/[\\/]/).filter(Boolean).pop() || 'Workspace';
    return await addWorkspaceProject(name, result.path);
  } catch (err) {
    console.error('[SessionBus] Failed to open directory dialog:', err);
    return null;
  }
}

export interface TerminalRunOutput {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly durationMs: number;
}

export async function executeTerminalCommand(
  command: string,
  cwd?: string,
): Promise<TerminalRunOutput> {
  try {
    const targetCwd = cwd || activeWorkspaceStore.get().path;
    const res = await desktopBridge.sendIpc<TerminalRunOutput>(IPC_CHANNELS.TERMINAL_EXECUTE, {
      command,
      cwd: targetCwd,
    });
    if (res) return res;
    return {
      exitCode: 1,
      stdout: '',
      stderr: 'Terminal IPC returned no execution response',
      durationMs: 0,
    };
  } catch (err) {
    return {
      exitCode: 1,
      stdout: '',
      stderr: err instanceof Error ? err.message : String(err),
      durationMs: 0,
    };
  }
}

// =============================================================================
// REACTIVE RUNTIME STATE & PROJECT HYDRATION
// =============================================================================

export const selectedModelStore = atom<ActiveModelConfig>({
  id: 'auto',
  name: 'Auto',
  provider: 'Gateway',
});

export const effortLevelStore = atom<string>('high');
export const permissionModeStore = atom<string>('Workspace Auto');
export const activeWorkspaceStore = atom<WorkspaceProject>(EMPTY_WORKSPACE_PROJECT);

export function setGroupBy(mode: SessionGroupByMode): void {
  groupByStore.set(mode);
  writeStorageJson(STORAGE_KEY_GROUP_BY, mode);
}

export function toggleGroupBy(): void {
  setGroupBy(groupByStore.get() === 'project' ? 'none' : 'project');
}

export function setSortOrder(order: SessionSortOrder): void {
  sortOrderStore.set(order);
  writeStorageJson(STORAGE_KEY_SORT_CONVERSATIONS, order);
}

export function toggleSortOrder(): void {
  setSortOrder(sortOrderStore.get() === 'updated' ? 'last-prompt' : 'updated');
}

export function setProjectSortOrder(order: ProjectSortOrder): void {
  projectSortOrderStore.set(order);
  writeStorageJson(STORAGE_KEY_SORT_PROJECTS, order);
}

function reorderCustomIds(
  currentStored: readonly string[],
  visibleIds: readonly string[],
  targetId: string,
  direction: 'up' | 'down',
): readonly string[] {
  const merged = [...currentStored];
  for (const id of visibleIds) {
    if (!merged.includes(id)) merged.push(id);
  }
  const visibleSequence = merged.filter((id) => visibleIds.includes(id));
  const posInVisible = visibleSequence.indexOf(targetId);
  if (posInVisible < 0) return merged;

  const swapWithPos = direction === 'up' ? posInVisible - 1 : posInVisible + 1;
  if (swapWithPos < 0 || swapWithPos >= visibleSequence.length) return merged;

  const partnerId = visibleSequence[swapWithPos];
  if (!partnerId) return merged;

  const idxA = merged.indexOf(targetId);
  const idxB = merged.indexOf(partnerId);
  if (idxA < 0 || idxB < 0) return merged;

  const next = [...merged];
  next[idxA] = partnerId;
  next[idxB] = targetId;
  return next;
}

export function moveSessionInCustomOrder(
  sessionId: string,
  direction: 'up' | 'down',
  visibleIds: readonly string[],
): void {
  const next = reorderCustomIds(customSessionOrderStore.get(), visibleIds, sessionId, direction);
  customSessionOrderStore.set(next);
  writeStorageJson(STORAGE_KEY_CUSTOM_SESSION_ORDER, next);
}

export function moveProjectInCustomOrder(
  projectId: string,
  direction: 'up' | 'down',
  visibleIds: readonly string[],
): void {
  const next = reorderCustomIds(customProjectOrderStore.get(), visibleIds, projectId, direction);
  customProjectOrderStore.set(next);
  writeStorageJson(STORAGE_KEY_CUSTOM_PROJECT_ORDER, next);
}

export function setSidebarFilters(patch: Partial<SidebarFilterState>): void {
  const next: SidebarFilterState = {
    ...sidebarFiltersStore.get(),
    ...patch,
  };
  sidebarFiltersStore.set(next);
  writeStorageJson(STORAGE_KEY_SIDEBAR_FILTERS, next);
}

export function toggleSidebarFilter(key: 'last7Days' | 'automationsOnly' | 'pluginsOnly'): void {
  const current = sidebarFiltersStore.get();
  setSidebarFilters({ [key]: !current[key] });
}

export function setEnvironmentFilter(environment: SessionEnvironmentFilter): void {
  setSidebarFilters({ environment });
}

export function resetAllSidebarFilters(): void {
  setTriageFilter('all');
  setSidebarFilters(DEFAULT_SIDEBAR_FILTERS);
  setShowArchivedOnly(false);
}

export function setDisplayFlags(patch: Partial<SidebarDisplayFlags>): void {
  const next: SidebarDisplayFlags = {
    ...displayFlagsStore.get(),
    ...patch,
  };
  displayFlagsStore.set(next);
  writeStorageJson(STORAGE_KEY_DISPLAY_FLAGS, next);
}

export function toggleDisplayFlag(key: 'showWorktree' | 'showDecorations'): void {
  const current = displayFlagsStore.get();
  setDisplayFlags({ [key]: !current[key] });
}

function ensureAutoPinnedIfEnabled(sessionId: string): void {
  if (!autoPinStore.get()) return;
  const current = sessionsStore.get();
  const target = current.find((s) => s.id === sessionId);
  if (!target || target.isPinned || target.isArchived) return;
  sessionsStore.set(
    current.map((s) => (s.id === sessionId ? { ...s, isPinned: true } : s)),
  );
  if (desktopBridge.isElectron) {
    void desktopBridge.sessionUpdateMeta({ sessionId, isPinned: true });
  }
}

export function setAutoPin(enabled: boolean): void {
  autoPinStore.set(enabled);
  writeStorageJson(STORAGE_KEY_AUTO_PIN, enabled);
  if (enabled) {
    for (const streamingId of streamingSessionIdsStore.get()) {
      ensureAutoPinnedIfEnabled(streamingId);
    }
  }
}

export function toggleAutoPin(): void {
  setAutoPin(!autoPinStore.get());
}

export function setShowArchivedOnly(enabled: boolean): void {
  showArchivedOnlyStore.set(enabled);
  writeStorageJson(STORAGE_KEY_ARCHIVED_ONLY, enabled);
}

export function toggleArchivedOnly(): void {
  setShowArchivedOnly(!showArchivedOnlyStore.get());
}

export function archiveSession(id: string): void {
  const currentArchived = archivedSessionIdsStore.get();
  if (!currentArchived.includes(id)) {
    const nextArchived = [...currentArchived, id];
    archivedSessionIdsStore.set(nextArchived);
    writeStorageJson(STORAGE_KEY_ARCHIVED_IDS, nextArchived);
  }
  sessionsStore.set(
    sessionsStore.get().map((s) => (s.id === id ? { ...s, isArchived: true } : s)),
  );
  if (activeSessionIdStore.get() === id && !showArchivedOnlyStore.get()) {
    const nextVisible = sessionsStore.get().find((s) => s.id !== id && !s.isArchived);
    const nextId = nextVisible?.id ?? '';
    activeSessionIdStore.set(nextId);
    $activeSliceSessionId.set(nextId || null);
  }
}

export function unarchiveSession(id: string): void {
  const currentArchived = archivedSessionIdsStore.get();
  if (currentArchived.includes(id)) {
    const nextArchived = currentArchived.filter((item) => item !== id);
    archivedSessionIdsStore.set(nextArchived);
    writeStorageJson(STORAGE_KEY_ARCHIVED_IDS, nextArchived);
  }
  sessionsStore.set(
    sessionsStore.get().map((s) => (s.id === id ? { ...s, isArchived: false } : s)),
  );
}

export function markAllSessionsAsRead(): void {
  for (const id of unreadSessionIdsStore.get()) {
    ackSessionViewed(id);
  }
  sessionsStore.set(
    sessionsStore.get().map((s) => ({
      ...s,
      statusIndicator: 'none' as const,
    })),
  );
}

function mapProjectRecords(records: readonly ProjectRecord[]): readonly WorkspaceProject[] {
  return records.map((rec) => ({
    id: rec.id,
    name: rec.name,
    path: rec.path,
    createdAt: rec.createdAt,
  }));
}

export async function initRuntimeSync(): Promise<void> {
  try {
    const projectRecords = await getWorkspaceGatewayPort().listProjects();
    if (projectRecords.length > 0) {
      const mappedProjects = mapProjectRecords(projectRecords);
      projectsStore.set(mappedProjects);
      if (!activeWorkspaceStore.get().path && mappedProjects[0]) {
        activeWorkspaceStore.set(mappedProjects[0]);
      }
    }

    if (desktopBridge.isElectron) {
      const state = await desktopBridge.sendIpc<RuntimeStateSnapshotPayload>(
        IPC_CHANNELS.RUNTIME_GET_STATE,
        { sessionKey: activeSessionIdStore.get() },
      );
      if (state) {
        if (state.model) {
          selectedModelStore.set({
            id: state.model.id,
            name: state.model.label,
            provider: state.model.provider,
          });
        }
        if (state.effort?.level) {
          effortLevelStore.set(state.effort.level.toLowerCase());
        }
        if (state.permissionsMode) {
          permissionModeStore.set(state.permissionsMode);
        }
        if (state.workspace?.path) {
          const matched = projectsStore
            .get()
            .find((p) => p.id === state.workspace.id || p.path === state.workspace.path);
          activeWorkspaceStore.set(
            matched ?? {
              id: state.workspace.id,
              name: state.workspace.label,
              path: state.workspace.path,
              createdAt: Date.now(),
            },
          );
        }
      }
    }

    await loadBots();
    await initializeSessionsFromDatabase();
    if (getWorkspaceGatewayPort().isLive()) {
      await loadApprovalsFromGateway();
    }
  } catch (err) {
    console.warn('[SessionBus] Failed to load runtime state from backend:', err);
  }
}

export async function updateSelectedModel(model: ActiveModelConfig): Promise<void> {
  selectedModelStore.set(model);
  try {
    await desktopBridge.sendIpc(IPC_CHANNELS.RUNTIME_SET_MODEL, {
      modelId: model.id,
      label: model.name,
      providerId: model.provider,
      sessionKey: activeSessionIdStore.get(),
    });
  } catch (err) {
    console.error('[SessionBus] Failed to sync model with backend:', err);
  }
}

export async function updateEffortLevel(effort: string): Promise<boolean> {
  const previous = effortLevelStore.get();
  effortLevelStore.set(effort);
  try {
    const applied = await desktopBridge.sendIpc<boolean>(IPC_CHANNELS.RUNTIME_SET_EFFORT, {
      level: effort,
      sessionKey: activeSessionIdStore.get(),
    });
    if (applied === true) return true;
    effortLevelStore.set(previous);
    return false;
  } catch (err) {
    effortLevelStore.set(previous);
    console.error('[SessionBus] Failed to sync effort with backend:', err);
    return false;
  }
}

export async function updatePermissionMode(mode: string): Promise<boolean> {
  const previous = permissionModeStore.get();
  permissionModeStore.set(mode);
  try {
    const applied = await desktopBridge.sendIpc<boolean>(IPC_CHANNELS.RUNTIME_SET_PERMISSION, {
      mode,
      sessionKey: activeSessionIdStore.get(),
    });
    if (applied === true) return true;
    permissionModeStore.set(previous);
    return false;
  } catch (err) {
    permissionModeStore.set(previous);
    console.error('[SessionBus] Failed to sync permission with backend:', err);
    return false;
  }
}

export async function updateActiveWorkspace(project: WorkspaceProject): Promise<void> {
  activeWorkspaceStore.set(project);
  try {
    await desktopBridge.sendIpc(IPC_CHANNELS.RUNTIME_SET_WORKSPACE, {
      workspaceId: project.id,
      workspaceName: project.name,
      workspacePath: project.path,
      sessionKey: activeSessionIdStore.get(),
    });
  } catch (err) {
    console.error('[SessionBus] Failed to sync workspace with backend:', err);
  }
}

// =============================================================================
// STREAMING STATE & UNIFIED DISPATCHER
// =============================================================================

export const streamingSessionIdsStore = atom<readonly string[]>([]);

export const activeStreamingSessionIdStore = computed(
  [streamingSessionIdsStore, activeSessionIdStore],
  (streamingIds, activeId): string | null =>
    activeId !== '' && streamingIds.includes(activeId) ? activeId : null,
);

export const isStreamingStore = computed(
  activeStreamingSessionIdStore,
  (streamingSessionId): boolean => streamingSessionId !== null,
);

export const activeThinkingStore = atom<string>('');
export const activeStreamingToolCallsStore = atom<readonly ToolCallExecution[]>([]);
export const currentTurnTokensStore = atom<number>(0);

const streamingAssistantMessageIds = new Map<string, string>();

function setSessionStreaming(sessionId: string, streaming: boolean): void {
  const current = streamingSessionIdsStore.get();
  const alreadyStreaming = current.includes(sessionId);
  if (streaming === alreadyStreaming) return;

  streamingSessionIdsStore.set(
    streaming ? [...current, sessionId] : current.filter((id) => id !== sessionId),
  );
  patchSessionSlice(sessionId, { busy: streaming, awaitingResponse: streaming });
  if (streaming) {
    ensureAutoPinnedIfEnabled(sessionId);
  }
}

function patchSession(
  sessionId: string,
  patch: (session: WorkspaceSession) => WorkspaceSession,
): boolean {
  const sessions = sessionsStore.get();
  const sessionIndex = sessions.findIndex((session) => session.id === sessionId);
  if (sessionIndex >= 0) {
    const next = sessions.map((session, index) => (index === sessionIndex ? patch(session) : session));
    sessionsStore.set(next);
    const updated = next[sessionIndex];
    if (updated) syncSessionToSlice(updated);
    return true;
  }

  const botSessions = botSessionsStore.get();
  const botIndex = botSessions.findIndex((session) => session.id === sessionId);
  if (botIndex >= 0) {
    const next = botSessions.map((session, index) => (index === botIndex ? patch(session) : session));
    botSessionsStore.set(next);
    const updated = next[botIndex];
    if (updated) syncSessionToSlice(updated);
    return true;
  }

  return false;
}

function findWorkspaceSession(sessionId: string): WorkspaceSession | undefined {
  return sessionsStore.get().find((session) => session.id === sessionId)
    ?? botSessionsStore.get().find((session) => session.id === sessionId);
}

export function appendMessageToSession(
  sessionId: string,
  message: WorkspaceMessage,
  clientId?: ClientId,
): void {
  const patched = patchSession(sessionId, (session) => ({
    ...session,
    updatedAt: Date.now(),
    lastPromptAt:
      message.role === 'user'
        ? Math.max(session.lastPromptAt ?? 0, message.timestamp)
        : session.lastPromptAt,
    messages: [...session.messages, message],
  }));
  if (!patched) return;
  if (message.role === 'assistant') {
    ensureAutoPinnedIfEnabled(sessionId);
  }
  const session = findWorkspaceSession(sessionId);
  if (session) void queueWorkspaceMessagePersistence(session, message, clientId);
}

export function updateAssistantMessageInSession(
  sessionId: string,
  messageId: string,
  updater: (msg: WorkspaceMessage) => WorkspaceMessage,
): void {
  const patched = patchSession(sessionId, (session) => ({
    ...session,
    updatedAt: Date.now(),
    messages: session.messages.map((m) => (m.id === messageId ? updater(m) : m)),
  }));
  if (!patched) return;
  const session = findWorkspaceSession(sessionId);
  const message = session?.messages.find((candidate) => candidate.id === messageId);
  if (session && message) void queueWorkspaceMessagePersistence(session, message);
}

function findLastUserMessageId(messages: readonly { readonly id: string; readonly role: string }[]): string | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i]?.role === 'user') {
      return messages[i]?.id ?? null;
    }
  }
  return null;
}

function markUserMessageDeliveryStatus(
  sessionId: string,
  status: MessageDeliveryStatus,
  targetMessageId?: string,
): void {
  patchSession(sessionId, (session) => {
    const resolvedId = targetMessageId ?? findLastUserMessageId(session.messages);
    if (!resolvedId) return session;
    const target = session.messages.find((m) => m.id === resolvedId);
    if (!target || target.deliveryStatus === status) return session;
    return {
      ...session,
      messages: session.messages.map((m) =>
        m.id === resolvedId ? { ...m, deliveryStatus: status } : m,
      ),
    };
  });

  if (sessionId === chatSessionIdStore.get()) {
    const chatMessages = chatMessagesStore.get();
    const resolvedId = targetMessageId ?? findLastUserMessageId(chatMessages);
    if (resolvedId) {
      const target = chatMessages.find((m) => m.id === resolvedId);
      if (target && target.deliveryStatus !== status) {
        chatMessagesStore.set(
          chatMessages.map((m) => (m.id === resolvedId ? { ...m, deliveryStatus: status } : m)),
        );
      }
    }
  }
}

function handleIncomingStreamChunk(chunk: AgentExecutionStreamChunk): void {
  const sessionId = chunk.sessionId;
  const assistantMessageId = streamingAssistantMessageIds.get(sessionId);
  if (!assistantMessageId) return;

  const isForeground = sessionId === activeSessionIdStore.get();

  switch (chunk.type) {
    case 'thought-delta': {
      markUserMessageDeliveryStatus(sessionId, 'read');
      const newThoughts = (activeThinkingStore.get() + chunk.content).trimStart();
      if (isForeground) activeThinkingStore.set(newThoughts);
      patchSessionSlice(sessionId, { thinking: newThoughts });
      updateAssistantMessageInSession(sessionId, assistantMessageId, (msg) => ({
        ...msg,
        thoughts: newThoughts,
      }));
      break;
    }

    case 'tool-call': {
      markUserMessageDeliveryStatus(sessionId, 'read');
      const toolCall: ToolCallExecution = {
        id:
          (typeof chunk.metadata?.toolCallId === 'string' && chunk.metadata.toolCallId) ||
          `tc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        toolName: chunk.content,
        args: (chunk.metadata?.args as Record<string, unknown>) || {},
        status: 'running',
      };
      const updatedTools = [...activeStreamingToolCallsStore.get(), toolCall];
      if (isForeground) activeStreamingToolCallsStore.set(updatedTools);
      patchSessionSlice(sessionId, { toolCalls: updatedTools });
      updateAssistantMessageInSession(sessionId, assistantMessageId, (msg) => ({
        ...msg,
        toolCalls: updatedTools,
      }));
      break;
    }

    case 'tool-result': {
      const durationMs =
        typeof chunk.metadata?.durationMs === 'number' ? chunk.metadata.durationMs : 140;
      const updatedTools = activeStreamingToolCallsStore.get().map((tc) =>
        tc.status === 'running'
          ? {
              ...tc,
              status: 'success' as const,
              result: chunk.content,
              durationMs,
            }
          : tc,
      );
      if (isForeground) activeStreamingToolCallsStore.set(updatedTools);
      patchSessionSlice(sessionId, { toolCalls: updatedTools });
      const widgetIds = extractAndRegisterPrismWidgets({
        sessionId,
        messageId: assistantMessageId,
        toolCalls: updatedTools,
      });
      updateAssistantMessageInSession(sessionId, assistantMessageId, (msg) => ({
        ...msg,
        toolCalls: updatedTools,
        ...(widgetIds.length > 0
          ? { widgetIds: Array.from(new Set([...(msg.widgetIds ?? []), ...widgetIds])) }
          : {}),
      }));
      break;
    }

    case 'text-delta': {
      markUserMessageDeliveryStatus(sessionId, 'read');
      updateAssistantMessageInSession(sessionId, assistantMessageId, (msg) => ({
        ...msg,
        content: msg.content + chunk.content,
      }));
      if (isForeground) currentTurnTokensStore.set(currentTurnTokensStore.get() + 1);
      break;
    }

    case 'finish': {
      markUserMessageDeliveryStatus(sessionId, 'read');
      streamingAssistantMessageIds.delete(sessionId);
      setSessionStreaming(sessionId, false);
      if (isForeground) {
        activeStreamingToolCallsStore.set([]);
        activeThinkingStore.set('');
        finishReasoningTurn();
      }
      break;
    }

    case 'error': {
      markUserMessageDeliveryStatus(sessionId, 'failed');
      updateAssistantMessageInSession(sessionId, assistantMessageId, (msg) => ({
        ...msg,
        content: msg.content
          ? `${msg.content}\n\n[Error: ${chunk.content}]`
          : `[Error: ${chunk.content}]`,
      }));
      streamingAssistantMessageIds.delete(sessionId);
      setSessionStreaming(sessionId, false);
      if (isForeground) {
        activeStreamingToolCallsStore.set([]);
        activeThinkingStore.set('');
        finishReasoningTurn();
      }
      break;
    }
  }
}

if (typeof window !== 'undefined') {
  desktopBridge.onIpc<AgentExecutionStreamChunk>(IPC_CHANNELS.AGENT_STREAM_EVENT, (chunk) => {
    handleIncomingStreamChunk(chunk);
  });
}

function isPromptAttachmentList(
  value: ClientId | readonly ChatAttachment[] | undefined,
): value is readonly ChatAttachment[] {
  return Array.isArray(value);
}

export function dispatchPromptToSession(
  sessionId: string,
  promptText: string,
  elementContext?: { selector: string; text: string; outerHtml?: string },
  attachments?: readonly ChatAttachment[],
): Promise<void>;
export function dispatchPromptToSession(
  sessionId: string,
  promptText: string,
  elementContext?: { selector: string; text: string; outerHtml?: string },
  clientId?: ClientId,
): Promise<SessionSendResult>;
export async function dispatchPromptToSession(
  sessionId: string,
  promptText: string,
  elementContext?: { selector: string; text: string; outerHtml?: string },
  clientIdOrAttachments?: ClientId | readonly ChatAttachment[],
): Promise<SessionSendResult | void> {
  const trimmed = promptText.trim();
  const attachments = isPromptAttachmentList(clientIdOrAttachments)
    ? clientIdOrAttachments
    : undefined;
  const clientId = typeof clientIdOrAttachments === 'string' ? clientIdOrAttachments : undefined;
  const hasAttachments = Boolean(attachments && attachments.length > 0);
  if ((!trimmed && !hasAttachments) || !sessionId) {
    return { ok: false, sessionId, status: 'rejected' };
  }

  const fullUserContent = elementContext
    ? `[Element Context: ${elementContext.selector} - ${elementContext.text}]\n${trimmed}`
    : trimmed;

  const retryPrompt = trimmed || fullUserContent;
  const userMessageId = clientId
    ? conversationMessageId(clientId)
    : `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const userMessage: WorkspaceMessage = {
    id: userMessageId,
    role: 'user',
    content: fullUserContent,
    timestamp: Date.now(),
    deliveryStatus: 'sending',
    retryPrompt,
    ...(hasAttachments ? { attachments } : {}),
  };

  appendMessageToSession(sessionId, userMessage, clientId);
  if (sessionId === chatSessionIdStore.get()) {
    chatMessagesStore.set([
      ...chatMessagesStore.get(),
      {
        id: userMessage.id,
        role: 'user',
        content: userMessage.content,
        timestamp: userMessage.timestamp,
        deliveryStatus: 'sending',
        retryPrompt,
        ...(hasAttachments ? { attachments } : {}),
      },
    ]);
  }

  const selectedModel = selectedModelStore.get();
  const effort = effortLevelStore.get();
  const mode = permissionModeStore.get();
  const activeWorkspace = activeWorkspaceStore.get();

  const allSessions = [...sessionsStore.get(), ...botSessionsStore.get()];
  const currentSession = allSessions.find((session) => session.id === sessionId);
  let effectiveModelId = selectedModel.name || selectedModel.id;

  if (currentSession?.botId) {
    const bot = botsStore.get().find((candidate) => candidate.id === currentSession.botId);
    if (bot?.modelPreference) {
      effectiveModelId = bot.modelPreference;
    }
  }

  startReasoningTurn(`turn-${Date.now()}`, sessionId, effectiveModelId);

  if (getWorkspaceGatewayPort().isLive()) {
    setSessionStreaming(sessionId, true);
    try {
      await flushWorkspaceMessagePersistence(sessionId);
      const result = attachments
        ? await sendMessageToGateway(sessionId, fullUserContent, attachments)
        : await sendMessageToGateway(sessionId, fullUserContent, clientId);
      if (!result.ok) {
        throw new Error(`The gateway rejected the message (${result.status ?? 'unknown status'}).`);
      }
      markUserMessageDeliveryStatus(sessionId, 'sent', userMessageId);
      return result;
    } catch (err) {
      console.error('[SessionBus] Gateway sendSessionMessage failed:', err);
      markUserMessageDeliveryStatus(sessionId, 'failed', userMessageId);
      setSessionStreaming(sessionId, false);
      if (sessionId === activeSessionIdStore.get()) finishReasoningTurn();
      const failureKey = roomSendFailureKey(err);
      const failureMessage =
        failureKey === 'room.error.needsLeader'
          ? 'This room is set to route only to the lead, but no lead is defined.'
          : failureKey === 'room.rules.error.offline'
            ? 'The gateway is not connected. The message could not be sent.'
            : failureKey === 'room.error.timeout'
              ? 'The gateway did not answer in time. The room may still be working.'
              : 'The message could not be sent to the room.';
      appendMessageToSession(sessionId, {
        id: `msg-err-${Date.now()}`,
        role: 'assistant',
        content: failureMessage,
        timestamp: Date.now(),
      });
      return { ok: false, sessionId, messageId: userMessageId, status: 'rejected' };
    }
  }

  const assistantId = `msg-asst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  streamingAssistantMessageIds.set(sessionId, assistantId);
  setSessionStreaming(sessionId, true);

  if (sessionId === activeSessionIdStore.get()) {
    activeThinkingStore.set('');
    activeStreamingToolCallsStore.set([]);
    currentTurnTokensStore.set(0);
  }

  appendMessageToSession(sessionId, {
    id: assistantId,
    role: 'assistant',
    content: '',
    timestamp: Date.now(),
  });

  const payload: GatewayPromptDispatchPayload = {
    sessionId,
    prompt: trimmed,
    modelId: effectiveModelId,
    effort,
    permissionsMode: mode,
    workspacePath: activeWorkspace.path,
    elementContext,
  };

  if (desktopBridge.isElectron) {
    try {
      await flushWorkspaceMessagePersistence(sessionId);
      const receipt = await desktopBridge.sendIpc<{ ok: boolean }>(
        IPC_CHANNELS.AGENT_DISPATCH_PROMPT,
        payload,
      );
      const accepted = receipt?.ok === true;
      if (accepted) {
        markUserMessageDeliveryStatus(sessionId, 'sent', userMessageId);
      } else {
        handleIncomingStreamChunk({
          sessionId,
          type: 'error',
          content: 'The desktop runtime rejected the prompt dispatch.',
        });
      }
      return {
        ok: accepted,
        sessionId,
        messageId: userMessageId,
        status: accepted ? 'dispatched' : 'rejected',
      };
    } catch (err) {
      console.error('[SessionBus] Failed to dispatch prompt via IPC:', err);
      handleIncomingStreamChunk({
        sessionId,
        type: 'error',
        content: err instanceof Error ? err.message : String(err),
      });
      return { ok: false, sessionId, messageId: userMessageId, status: 'rejected' };
    }
  }

  handleIncomingStreamChunk({
    sessionId,
    type: 'error',
    content: 'Desktop runtime bridge unavailable. Prompts require the Electron desktop or Gateway.',
  });
  return { ok: false, sessionId, messageId: userMessageId, status: 'rejected' };
}

/**
 * Retries a previously failed user turn by removing the failed message entry and
 * re-dispatching its preserved `retryPrompt` (or `content`) and attachments.
 */
export async function retryFailedTurn(
  sessionId: string,
  failedMessageId: string,
): Promise<void> {
  if (!sessionId || !failedMessageId) return;

  const allSessions = [...sessionsStore.get(), ...botSessionsStore.get()];
  const session = allSessions.find((item) => item.id === sessionId);
  const failedFromSession = session?.messages.find((msg) => msg.id === failedMessageId);
  const failedFromSlice = getSessionSlice(sessionId)?.messages.find(
    (msg) => msg.id === failedMessageId,
  );
  const failedFromChat =
    sessionId === chatSessionIdStore.get()
      ? chatMessagesStore.get().find((msg) => msg.id === failedMessageId)
      : undefined;

  const failedMessage = failedFromSession ?? failedFromSlice ?? failedFromChat;
  if (!failedMessage) return;

  const promptToRetry = (failedMessage.retryPrompt ?? failedMessage.content).trim();
  const attachments = failedMessage.attachments;
  if (!promptToRetry && (!attachments || attachments.length === 0)) return;

  patchSession(sessionId, (current) => ({
    ...current,
    messages: current.messages.filter((msg) => msg.id !== failedMessageId),
  }));

  const slice = getSessionSlice(sessionId);
  if (slice) {
    patchSessionSlice(sessionId, {
      messages: slice.messages.filter((msg) => msg.id !== failedMessageId),
    });
  }

  if (sessionId === chatSessionIdStore.get()) {
    chatMessagesStore.set(
      chatMessagesStore.get().filter((msg) => msg.id !== failedMessageId),
    );
  }

  await dispatchPromptToSession(sessionId, promptToRetry, undefined, attachments);
}

export async function dispatchPromptToAgent(
  promptText: string,
  elementContext?: { selector: string; text: string; outerHtml?: string },
  attachments?: readonly ChatAttachment[],
): Promise<void> {
  const activeId = activeSessionIdStore.get();
  if (!activeId) return;
  await dispatchPromptToSession(activeId, promptText, elementContext, attachments);
}

export function deliverPromptToBot(
  botId: string,
  promptText: string,
  attachments?: readonly ChatAttachment[],
): Promise<void>;
export function deliverPromptToBot(
  botId: string,
  promptText: string,
  clientId?: ClientId,
): Promise<SessionSendResult>;
export async function deliverPromptToBot(
  botId: string,
  promptText: string,
  clientIdOrAttachments?: ClientId | readonly ChatAttachment[],
): Promise<SessionSendResult | void> {
  const trimmed = promptText.trim();
  const hasAttachments = isPromptAttachmentList(clientIdOrAttachments)
    && clientIdOrAttachments.length > 0;
  if (!trimmed && !hasAttachments) {
    return { ok: false, sessionId: '', status: 'rejected' };
  }

  const sessionId = ensureBotSession(botId);
  return isPromptAttachmentList(clientIdOrAttachments)
    ? dispatchPromptToSession(sessionId, trimmed, undefined, clientIdOrAttachments)
    : dispatchPromptToSession(sessionId, trimmed, undefined, clientIdOrAttachments);
}

export function cancelActiveStream(): void {
  const activeSessionId = activeSessionIdStore.get();
  if (!activeSessionId) return;

  const assistantMessageId = streamingAssistantMessageIds.get(activeSessionId);
  if (assistantMessageId) {
    updateAssistantMessageInSession(activeSessionId, assistantMessageId, (msg) => ({
      ...msg,
      content: msg.content ? `${msg.content} [Turn cancelled by user]` : '[Turn cancelled by user]',
    }));
  }

  streamingAssistantMessageIds.delete(activeSessionId);
  setSessionStreaming(activeSessionId, false);
  activeStreamingToolCallsStore.set([]);
  activeThinkingStore.set('');

  if (getWorkspaceGatewayPort().isLive()) {
    void getWorkspaceGatewayPort().interruptSession(activeSessionId).catch((err: unknown) => {
      console.error('[SessionBus] Failed to interrupt gateway session:', err);
    });
  }

  if (desktopBridge.isElectron) {
    void desktopBridge.sendIpc(IPC_CHANNELS.GATEWAY_CANCEL_PROMPT, { sessionId: activeSessionId });
  }
}

function updateApprovalStatusInMessages(
  sessionId: string,
  approvalId: string,
  status: 'approved' | 'rejected' | 'deferred',
  decisionReason?: string,
): void {
  const patchList = (list: readonly WorkspaceSession[]): readonly WorkspaceSession[] =>
    list.map((s) => {
      if (s.id !== sessionId) return s;
      return {
        ...s,
        messages: s.messages.map((m) =>
          m.approvalRequest?.id === approvalId
            ? {
                ...m,
                approvalRequest: {
                  ...m.approvalRequest,
                  status,
                  ...(decisionReason !== undefined ? { decisionReason } : {}),
                },
              }
            : m,
        ),
      };
    });

  sessionsStore.set(patchList(sessionsStore.get()));
  botSessionsStore.set(patchList(botSessionsStore.get()));
}

function findMatchingServerApprovalId(approvalId: string): string | null {
  for (const request of serverRequestsStore.get()) {
    if (request.kind !== 'approval') continue;
    if (request.id === approvalId) return request.id;
    const raw = request.rawParams as unknown as Record<string, unknown>;
    const nested = raw?.approval as Record<string, unknown> | undefined;
    if (nested?.id === approvalId) return request.id;
  }
  return null;
}

export function approvePendingRequest(sessionId: string, approvalId: string): void {
  updateApprovalStatusInMessages(sessionId, approvalId, 'approved');

  const serverReqId = findMatchingServerApprovalId(approvalId);
  if (serverReqId) {
    resolveApprovalServerRequest(serverReqId, { choice: 'allow', scope: 'once' });
    return;
  }

  if (getWorkspaceGatewayPort().isLive()) {
    void resolveGatewayApproval(approvalId, 'approve', sessionId).catch((err: unknown) => {
      console.error('[SessionBus] Failed to resolve approval:', err);
    });
  }
}

export function rejectPendingRequest(sessionId: string, approvalId: string, reason?: string): void {
  updateApprovalStatusInMessages(sessionId, approvalId, 'rejected', reason);

  const serverReqId = findMatchingServerApprovalId(approvalId);
  if (serverReqId) {
    resolveApprovalServerRequest(serverReqId, {
      choice: 'deny',
      customResponse: reason,
    });
    return;
  }

  if (getWorkspaceGatewayPort().isLive()) {
    void resolveGatewayApproval(approvalId, 'reject', sessionId).catch((err: unknown) => {
      console.error('[SessionBus] Failed to reject approval:', err);
    });
  }
}

export function deferPendingRequest(sessionId: string, approvalId: string): void {
  updateApprovalStatusInMessages(sessionId, approvalId, 'deferred');
}

export function feedbackPendingRequest(
  sessionId: string,
  approvalId: string,
  feedback: string,
): void {
  const clarifyMatch = serverRequestsStore
    .get()
    .find((req) => req.kind === 'clarify' && req.id === approvalId);
  if (clarifyMatch) {
    resolveClarifyServerRequest(clarifyMatch.id, feedback);
    return;
  }

  const serverReqId = findMatchingServerApprovalId(approvalId);
  if (serverReqId) {
    rejectServerRequest(serverReqId, feedback);
  }
  rejectPendingRequest(sessionId, approvalId, feedback);
  void dispatchPromptToAgent(feedback);
}

// =============================================================================
// CRON JOBS (Delegated via DesktopBridge)
// =============================================================================

export async function listCronJobs(): Promise<readonly CronJob[]> {
  return desktopBridge.cronListJobs();
}

export async function getCronJob(jobId: string): Promise<CronJob> {
  return desktopBridge.cronGetJob(jobId);
}

export async function createCronJob(payload: CronJobCreatePayload): Promise<CronJob> {
  return desktopBridge.cronCreateJob(payload);
}

export async function updateCronJob(jobId: string, updates: CronJobUpdates): Promise<CronJob> {
  return desktopBridge.cronUpdateJob(jobId, updates);
}

export async function pauseCronJob(jobId: string): Promise<CronJob> {
  return desktopBridge.cronPauseJob(jobId);
}

export async function resumeCronJob(jobId: string): Promise<CronJob> {
  return desktopBridge.cronResumeJob(jobId);
}

export async function triggerCronJob(jobId: string): Promise<CronJob> {
  return desktopBridge.cronTriggerJob(jobId);
}

export async function deleteCronJob(jobId: string): Promise<{ ok: boolean }> {
  return desktopBridge.cronDeleteJob(jobId);
}

export async function listCronDeliveryTargets(): Promise<readonly CronDeliveryTarget[]> {
  return desktopBridge.cronDeliveryTargets();
}

export async function getCronBudget(): Promise<CronBudgetOverview> {
  return desktopBridge.cronBudget();
}

/** Resets SessionBus stores cleanly during automated unit tests. */
export function resetSessionBusForTests(): void {
  gatewaySessionsUnsubscribe?.();
  gatewaySessionsUnsubscribe = null;
  projectsStore.set([]);
  sessionsStore.set([]);
  botSessionsStore.set([]);
  legacyBotsStore.set([]);
  localGroupsStore.set([]);
  selectedBotIdStore.set(null);
  selectedGroupIdStore.set(null);
  pinnedBotIdsStore.set([]);
  activeSessionIdStore.set('');
  $activeSliceSessionId.set(null);
  splitSessionIdStore.set(null);
  pickedElementStore.set(null);
  pendingTerminalCwdStore.set(null);
  activeWorkspaceStore.set(EMPTY_WORKSPACE_PROJECT);
  streamingSessionIdsStore.set([]);
  streamingAssistantMessageIds.clear();
  activeThinkingStore.set('');
  activeStreamingToolCallsStore.set([]);
  currentTurnTokensStore.set(0);
  groupByStore.set('project');
  sortOrderStore.set('updated');
  projectSortOrderStore.set('updated');
  customSessionOrderStore.set([]);
  customProjectOrderStore.set([]);
  sidebarFiltersStore.set(DEFAULT_SIDEBAR_FILTERS);
  displayFlagsStore.set(DEFAULT_DISPLAY_FLAGS);
  autoPinStore.set(false);
  showArchivedOnlyStore.set(false);
  archivedSessionIdsStore.set([]);
}

export type {
  BackgroundTask,
  ProjectRecord,
  ProjectSortOrder,
  SessionEnvironment,
  SessionEnvironmentFilter,
  SessionGroupByMode,
  SessionSortOrder,
  SessionSource,
  SidebarDisplayFlags,
  SidebarFilterState,
  CRON_IPC_CHANNELS,
};
