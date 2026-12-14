import { atom, computed } from 'nanostores';
import type { AgentId } from '@zavorth/gateway-client-core';
import { createTranslator, getLoadedLocaleDictionary, type BotGroupSummary, type BotSummary, type ChatAttachment, type SidebarTab } from '@zavorth/ui';
import { localeStore } from '../i18n/LocaleBus.js';
import type {
  BackgroundTask,
  MessageDeliveryStatus,
  ProjectSortOrder,
  SessionEnvironment,
  SessionEnvironmentFilter,
  SessionGroupByMode,
  SessionOwnerStamp,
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
import {
  ackSessionViewed,
  markSessionFailed,
  markSessionUnreadFinished,
  setTriageFilter,
  unreadSessionIdsStore,
} from './sessionUnreadStore.js';
import { desktopBridge } from '../bridge/DesktopBridge.js';
import { openRightPaneTab } from '../workspace/workspaceLayoutStorage.js';
import { fetchGatewayHttpJson } from '../gateway/gatewayHttpClient.js';
import { buildAmbientContextPreambleIfChanged } from '../workspace/ambientPanelContext.js';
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
  type SavedSessionRecord,
} from '../contracts/IpcContracts.js';
import { isFeatureEnabled } from '../gateway/FeatureFlags.js';
import { gatewayStatusStore } from '../shell/LayoutBus.js';
import {
  canReusePriorSessionFields,
  resolveSessionOwner,
} from './sessionOwnerStamp.js';
import {
  chatMessagesStore,
  chatSessionIdStore,
  chatStreamingStore,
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
  resolveGatewayApproval,
  sendMessageToGateway,
} from '../gateway/GatewayStores.js';
import { getWorkspaceGatewayPort } from '../gateway/IWorkspaceGatewayPort.js';
import { getRendererGatewayClient } from '../gateway/RendererGatewayClient.js';
import { roomSendFailureKey } from '../gateway/roomSendFailure.js';
import {
  rejectServerRequest,
  resolveApprovalServerRequest,
  resolveClarifyServerRequest,
  serverRequestsStore,
} from '../gateway/serverRequestsStore.js';
import { startReasoningTurn, finishReasoningTurn } from '../tokens/tokenomicsStore.js';
import {
  inferErrorSurface,
  userFacingErrorMessage,
} from '../failure/errorSurfaceInference.js';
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

export interface ActiveModelConfig {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
}

export const projectsStore = atom<readonly WorkspaceProject[]>([]);
export const sessionsStore = atom<readonly WorkspaceSession[]>([]);
export const botSessionsStore = atom<readonly WorkspaceSession[]>([]);
export const selectedBotIdStore = atom<string | null>(null);

export function setSelectedBotId(botId: string | null): void {
  selectedBotIdStore.set(botId);
}

import {
  activeSessionIdStore,
  selectedConversationStore,
} from '../conversation/ConversationStore.js';
import { rendererLogger } from '../logging/rendererLogger.js';
export { activeSessionIdStore };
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

/**
 * Per-session web-search toggle written by the composer
 * (`zavorth:session-web-search` map). Returns undefined when the user never
 * touched the toggle so the backend declarative exposure decides (ADR-058).
 */
function readSessionWebSearchEnabled(sessionId: string): boolean | undefined {
  const raw = readStorageRaw('zavorth:session-web-search');
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const value = parsed[sessionId];
    return typeof value === 'boolean' ? value : undefined;
  } catch {
    return undefined;
  }
}

function writeStorageJson(key: string, value: unknown): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (error) { rendererLogger.debug('Restricted storage environment', error); }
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
    } catch (error) { rendererLogger.debug('Ignore invalid JSON', error); }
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
    } catch (error) { rendererLogger.debug('Ignore invalid JSON', error); }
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
    } catch (error) { rendererLogger.debug('Ignore invalid JSON', error); }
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
  } catch (error) { rendererLogger.debug('Ignore invalid JSON', error); }
  return [];
}

function readStoredBoolean(key: string, fallback: boolean): boolean {
  const raw = readStorageRaw(key);
  if (!raw) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'boolean') return parsed;
  } catch (error) { rendererLogger.debug('Ignore invalid JSON', error); }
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
  } catch (error) { rendererLogger.debug('Ignore invalid JSON', error); }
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
  } catch (error) { rendererLogger.debug('Ignore invalid JSON', error); }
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

/** The session row from either store; undefined while a fresh id is unlisted. */
export function findSessionById(id: string): WorkspaceSession | undefined {
  return (
    sessionsStore.get().find((session) => session.id === id) ??
    botSessionsStore.get().find((session) => session.id === id)
  );
}

export function setActiveSession(id: string): void {
  closeRoomChatSession();
  activeSessionIdStore.set(id);
  $activeSliceSessionId.set(id || null);
  if (id && getWorkspaceGatewayPort().isLive()) {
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

function mapRecordToSession(record: SavedSessionRecord): WorkspaceSession {
  const messages = record.messages.map((m) => {
    let parsedToolCalls: readonly ToolCallExecution[] | undefined;
    if (m.toolCallsJson) {
      try {
        parsedToolCalls = JSON.parse(m.toolCallsJson) as readonly ToolCallExecution[];
      } catch (error) {
        rendererLogger.warn('[SessionBus] Failed to parse saved toolCallsJson:', error);
      }
    }
    return {
      id: m.id,
      role: m.role,
      content: m.content,
      timestamp: m.timestamp,
      thoughts: m.thoughts,
      toolCalls: parsedToolCalls,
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

/**
 * Rebuilds the unified session rows from the stamped gateway cache. Cached
 * fields (transcript, cwd, pin state) only ride along when the prior row came
 * from the same exact owner; a profile/connection switch starts from the fresh
 * row's truth instead of splicing a same-named session from the previous home.
 */
export function mergeGatewaySessionsIntoBus(): void {
  const archivedIds = archivedSessionIdsStore.get();
  const knownProjects = projectsStore.get();
  const activeOwner = resolveSessionOwner(gatewayStatusStore.get()) ?? undefined;
  const gatewaySessions = gatewaySessionsStore.get();
  const existingById = new Map(sessionsStore.get().map((item) => [item.id, item]));
  const mappedSessions = gatewaySessions.map((summary): WorkspaceSession => {
    const owner = summary.owner ?? activeOwner;
    const cached = existingById.get(summary.id);
    const prior = canReusePriorSessionFields(cached?.owner, owner) ? cached : undefined;
    const workspaceHint = summary.workspace ?? undefined;
    const matchedProject = workspaceHint
      ? knownProjects.find((p) => p.id === workspaceHint || p.path === workspaceHint)
      : undefined;
    const messages = prior?.messages ?? [];
    return {
      id: summary.id,
      title: summary.title,
      isPinned: prior?.isPinned ?? false,
      workspaceId: prior?.workspaceId ?? matchedProject?.id,
      workspaceName: prior?.workspaceName ?? matchedProject?.name,
      botId: prior?.botId ?? summary.agentId,
      statusIndicator: summary.status === 'active' ? 'blue' : 'none',
      createdAt: summary.createdAt,
      updatedAt: summary.updatedAt,
      lastPromptAt: prior?.lastPromptAt ?? computeLastPromptAt(messages),
      cwd: prior?.cwd ?? workspaceHint,
      repoName: prior?.repoName,
      worktreeBranch: prior?.worktreeBranch,
      environment: prior?.environment,
      source: prior?.source,
      isArchived: summary.status === 'archived' || archivedIds.includes(summary.id),
      messages,
      subagents: prior?.subagents ?? [],
      activeTasks: prior?.activeTasks ?? [],
      ...(owner ? { owner } : {}),
    };
  });
  sessionsStore.set(mappedSessions);
  for (const session of mappedSessions) {
    syncSessionToSlice(session);
  }

  const activeId = activeSessionIdStore.get();
  const isBot = botSessionsStore.get().some((session) => session.id === activeId);
  const isRoom = selectedConversationStore.get()?.kind === 'channel';
  if (!isBot && !isRoom && !mappedSessions.some((session) => session.id === activeId)) {
    const fallbackId = mappedSessions.find((s) => !s.isArchived)?.id ?? mappedSessions[0]?.id ?? '';
    activeSessionIdStore.set(fallbackId);
    $activeSliceSessionId.set(fallbackId || null);
  }
}

/** Loads canonical gateway sessions and local SQLite cache into unified session state. */
export async function initializeSessionsFromDatabase(): Promise<void> {
  const archivedIds = archivedSessionIdsStore.get();

  if (isFeatureEnabled('FEAT_REAL_SESSIONS') || getWorkspaceGatewayPort().isLive()) {
    await loadSessionsFromGateway();
    mergeGatewaySessionsIntoBus();
    return;
  }

  try {
    const owner = resolveSessionOwner(gatewayStatusStore.get()) ?? undefined;
    const [records, gatewaySessions] = await Promise.all([
      desktopBridge.sessionListAll(),
      desktopBridge.sessionGatewayList(),
    ]);
    const cached = new Map(records.map((record) => [record.id, record]));
    const existingById = new Map(sessionsStore.get().map((item) => [item.id, item]));
    const sessions = gatewaySessions.map((summary): WorkspaceSession => {
      const record = cached.get(summary.key);
      const cachedSession = existingById.get(summary.key);
      const prior = canReusePriorSessionFields(cachedSession?.owner, owner)
        ? cachedSession
        : undefined;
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
        ...(owner ? { owner } : {}),
      };
    });
    sessionsStore.set(sessions);
    for (const session of sessions) {
      syncSessionToSlice(session);
    }

    const activeId = activeSessionIdStore.get();
    const isBot = botSessionsStore.get().some((session) => session.id === activeId);
    const isRoom = selectedConversationStore.get()?.kind === 'channel';
    if (!isBot && !isRoom && !sessions.some((session) => session.id === activeId)) {
      const fallbackId = sessions.find((s) => !s.isArchived)?.id ?? sessions[0]?.id ?? '';
      activeSessionIdStore.set(fallbackId);
      $activeSliceSessionId.set(fallbackId || null);
    }
  } catch (err) {
    rendererLogger.warn('[SessionBus] Failed to load gateway sessions:', err);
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
  if (desktopBridge.isElectron) {
    void desktopBridge.sessionDelete(id);
  }
}

// =============================================================================
// BOTS & MULTI-AGENT GROUPS (Gateway Unified, Zero Hardcoded Defaults)
// =============================================================================

export const legacyBotsStore = atom<readonly BotSummary[]>([]);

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
  const translate = createTranslator(locale, getLoadedLocaleDictionary(locale));
  const roleText = bot.mandate || bot.role;
  const parts = [translate('bots.chat.greeting', { name: bot.name })];
  if (roleText) {
    parts.push(`${roleText}.`);
  }
  parts.push(translate('bots.chat.howCanIHelp'));
  return parts.join('\n\n');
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
    messages: [],
    subagents: [],
    activeTasks: [],
  };

  botSessionsStore.set([session, ...botSessionsStore.get()]);
  syncSessionToSlice(session);
  return sessionId;
}

export const editingBotStore = atom<BotSummary | null>(null);
export const inspectedBotIdStore = atom<string | null>(null);

export function openBotInspector(botId: string): void {
  inspectedBotIdStore.set(botId);
}

export function closeBotInspector(): void {
  inspectedBotIdStore.set(null);
}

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

export const localGroupsStore = atom<readonly BotGroupSummary[]>([]);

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
  if (isFeatureEnabled('FEAT_REAL_BOTS')) return group.id;

  const existing = botSessionsStore.get().find((session) => session.id === group.sessionId);
  if (existing) return existing.id;

  const now = Date.now();
  const sessionId = group.sessionId ?? `group-${now}`;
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

const BOT_PROFILES_STORAGE_KEY = 'zavorth.bot.profiles.v1';

type StoredBotProfileMap = Record<string, BotSummary>;

function readStoredBotProfiles(): StoredBotProfileMap {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(BOT_PROFILES_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as StoredBotProfileMap)
      : {};
  } catch (error: unknown) {
    rendererLogger.warn('[SessionBus] Failed to read stored bot profiles:', error);
    return {};
  }
}

function writeStoredBotProfiles(profiles: StoredBotProfileMap): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(BOT_PROFILES_STORAGE_KEY, JSON.stringify(profiles));
  } catch (error: unknown) {
    rendererLogger.warn('[SessionBus] Failed to persist bot profiles:', error);
  }
}

export function hydrateStoredBotProfile(bot: BotSummary): BotSummary {
  const stored = readStoredBotProfiles()[bot.id];
  if (!stored) return bot;
  return { ...stored, ...bot, shape: stored.shape ?? bot.shape, color: stored.color ?? bot.color, mandate: stored.mandate ?? bot.mandate, agentsMd: stored.agentsMd ?? bot.agentsMd };
}

export function saveBot(bot: BotSummary): void {
  const upsert = (list: readonly BotSummary[]): readonly BotSummary[] => {
    const exists = list.some((b) => b.id === bot.id);
    return exists ? list.map((b) => (b.id === bot.id ? bot : b)) : [bot, ...list];
  };

  const existedInLegacy = legacyBotsStore.get().some((b) => b.id === bot.id);
  const existedInGateway = gatewayBotsStore.get().some((b) => b.id === bot.id);
  legacyBotsStore.set(upsert(legacyBotsStore.get()));
  gatewayBotsStore.set(upsert(gatewayBotsStore.get()));

  const profiles = readStoredBotProfiles();
  profiles[bot.id] = bot;
  writeStoredBotProfiles(profiles);

  if (existedInLegacy || existedInGateway) {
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
  }

  const gwClient = getRendererGatewayClient() as
    | (ReturnType<typeof getRendererGatewayClient> & {
        readonly call?: (method: string, params: Record<string, unknown>) => Promise<unknown>;
      })
    | null;
  if (gwClient && gwClient.state === 'connected') {
    const extendedPayload: Record<string, unknown> = {
      agentId: bot.id,
      name: bot.name,
      role: bot.role,
      modelProfile: bot.modelPreference ?? null,
      isolationMode: bot.isolationMode,
      mandate: bot.mandate ?? null,
      agentsMd: bot.agentsMd ?? null,
      shape: bot.shape ?? null,
      color: bot.color ?? null,
      allowedTools: bot.allowedTools ?? null,
    };
    const syncPromise = existedInGateway
      ? gwClient.updateAgent?.({
          agentId: bot.id as AgentId,
          name: bot.name,
          role: bot.role,
          modelProfile: bot.modelPreference ?? null,
        })
      : gwClient.createAgent?.({
          name: bot.name,
          role: bot.role,
          modelProfile: bot.modelPreference ?? null,
        });
    if (syncPromise) {
      void syncPromise.catch((error: unknown) => {
        rendererLogger.warn('[SessionBus] Failed to sync bot with gateway:', error);
      });
    }
    if (typeof gwClient.call === 'function') {
      void gwClient.call('agents.profile.upsert', extendedPayload).catch(() => {
        // Older gateways without agents.profile.upsert rely on local persisted profile map
      });
    }
  }
}

export function deleteBot(botId: string): void {
  legacyBotsStore.set(legacyBotsStore.get().filter((b) => b.id !== botId));
  gatewayBotsStore.set(gatewayBotsStore.get().filter((b) => b.id !== botId));
  botSessionsStore.set(botSessionsStore.get().filter((s) => s.botId !== botId));

  const profiles = readStoredBotProfiles();
  if (botId in profiles) {
    delete profiles[botId];
    writeStoredBotProfiles(profiles);
  }

  const gwClient = getRendererGatewayClient() as
    | (ReturnType<typeof getRendererGatewayClient> & {
        readonly deleteAgent?: (params: { readonly agentId: AgentId }) => Promise<unknown>;
        readonly call?: (method: string, params: Record<string, unknown>) => Promise<unknown>;
      })
    | null;
  if (gwClient && gwClient.state === 'connected') {
    const deletePromise =
      gwClient.deleteAgent?.({ agentId: botId as AgentId }) ??
      gwClient.call?.('agents.delete', { agentId: botId });
    if (deletePromise) {
      void deletePromise.catch((error: unknown) => {
        rendererLogger.warn('[SessionBus] Failed to delete bot on gateway:', error);
      });
    }
  }
}

export const pendingTerminalCwdStore = atom<string | null>(null);

export function openProjectInTerminal(projectPath: string): void {
  pendingTerminalCwdStore.set(projectPath);
  openRightPaneTab('terminal');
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

interface MintedSession {
  readonly key: string;
  readonly owner?: SessionOwnerStamp;
}

/** The exact owner a new gateway session will carry; undefined on the local plane. */
function currentSessionOwner(): SessionOwnerStamp | undefined {
  return resolveSessionOwner(gatewayStatusStore.get()) ?? undefined;
}

/**
 * Mints a session on whichever plane is serving. The owner is captured before
 * the async create, so the optimistic row records the route that actually
 * minted it rather than whatever the window shows when the call resolves.
 */
async function mintSessionViaGatewayOrBridge(title: string): Promise<MintedSession> {
  const port = getWorkspaceGatewayPort();
  if (port.isLive() || isFeatureEnabled('FEAT_REAL_SESSIONS')) {
    const owner = currentSessionOwner();
    const key = await createRealGatewaySession(title);
    return owner ? { key, owner } : { key };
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
  return { key: result.key };
}

/** String-returning seam kept for `branchSession`'s injectable creator. */
async function createSessionViaGatewayOrBridge(title: string): Promise<string> {
  return (await mintSessionViaGatewayOrBridge(title)).key;
}

export async function createNewSession(title = 'New Session'): Promise<string> {
  const minted = await mintSessionViaGatewayOrBridge(title);
  const key = minted.key;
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
    ...(minted.owner ? { owner: minted.owner } : {}),
  };
  sessionsStore.set([newSession, ...sessionsStore.get()]);
  activeSessionIdStore.set(key);
  $activeSliceSessionId.set(key);
  if (key && getWorkspaceGatewayPort().isLive()) {
    openChatSession(key);
  }
  syncSessionToSlice(newSession);
  return key;
}

export interface ImportedConversationPayload {
  readonly title: string;
  readonly messages: readonly {
    readonly role: 'user' | 'assistant' | 'system';
    readonly content: string;
    readonly timestamp: number;
  }[];
}

export function parseImportedConversationText(
  filename: string,
  rawContent: string,
): ImportedConversationPayload | null {
  const trimmed = rawContent.trim();
  if (!trimmed) return null;

  const fallbackTitle =
    filename.replace(/\.(json|md|markdown|txt)$/i, '').trim() || 'Imported Chat';

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const rawMessages: unknown[] = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { messages?: unknown[] }).messages)
          ? (parsed as { messages: unknown[] }).messages
          : [];

      const parsedTitle =
        !Array.isArray(parsed) &&
        parsed &&
        typeof parsed === 'object' &&
        typeof (parsed as { title?: unknown }).title === 'string' &&
        (parsed as { title: string }).title.trim()
          ? (parsed as { title: string }).title.trim()
          : fallbackTitle;

      const messages = rawMessages
        .map((entry, idx) => {
          if (!entry || typeof entry !== 'object') return null;
          const record = entry as Record<string, unknown>;
          const content =
            typeof record.content === 'string'
              ? record.content
              : typeof record.text === 'string'
                ? record.text
                : '';
          if (!content.trim()) return null;
          const rawRole = typeof record.role === 'string' ? record.role.toLowerCase() : 'user';
          const role: 'user' | 'assistant' | 'system' =
            rawRole === 'assistant' || rawRole === 'model'
              ? 'assistant'
              : rawRole === 'system'
                ? 'system'
                : 'user';
          const timestamp =
            typeof record.timestamp === 'number' && Number.isFinite(record.timestamp)
              ? record.timestamp
              : Date.now() + idx;
          return { role, content, timestamp };
        })
        .filter((item): item is ImportedConversationPayload['messages'][number] => Boolean(item));

      if (messages.length > 0) {
        return { title: parsedTitle, messages };
      }
    } catch {
      return null;
    }
  }

  // Markdown / Plain text transcript parsing (# Title, ## User / ### Assistant or **Role:** blocks)
  const lines = trimmed.split(/\r?\n/);
  let title = fallbackTitle;
  let contentStartIdx = 0;
  if (lines[0]?.startsWith('# ')) {
    title = lines[0].slice(2).trim() || fallbackTitle;
    contentStartIdx = 1;
  }

  const messages: Array<{
    readonly role: 'user' | 'assistant' | 'system';
    readonly content: string;
    readonly timestamp: number;
  }> = [];
  let currentRole: 'user' | 'assistant' | 'system' = 'user';
  let buffer: string[] = [];

  const flushBuffer = () => {
    const body = buffer.join('\n').trim();
    if (body) {
      messages.push({
        role: currentRole,
        content: body,
        timestamp: Date.now() + messages.length,
      });
    }
    buffer = [];
  };

  for (let i = contentStartIdx; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const headingMatch = line.match(/^#{2,3}\s+(user|you|assistant|zavorth|model|system)\b[:\s-]*(.*)$/i);
    const labelMatch = line.match(/^\*{0,2}(user|you|assistant|zavorth|model|system)\*{0,2}:\s*(.*)$/i);
    const match = headingMatch ?? labelMatch;
    if (match) {
      flushBuffer();
      const rawSpeaker = match[1]?.toLowerCase() ?? 'user';
      currentRole =
        rawSpeaker === 'assistant' || rawSpeaker === 'zavorth' || rawSpeaker === 'model'
          ? 'assistant'
          : rawSpeaker === 'system'
            ? 'system'
            : 'user';
      if (match[2]?.trim()) {
        buffer.push(match[2].trim());
      }
      continue;
    }
    buffer.push(line);
  }
  flushBuffer();

  if (messages.length === 0) {
    return null;
  }

  return { title, messages };
}

export function importConversationSession(filename: string, rawContent: string): string | null {
  const payload = parseImportedConversationText(filename, rawContent);
  if (!payload) return null;

  const id = `import-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const now = Date.now();
  const newSession: WorkspaceSession = {
    id,
    title: payload.title,
    isPinned: false,
    statusIndicator: 'none',
    createdAt: now,
    updatedAt: now,
    messages: payload.messages.map((msg, idx) => ({
      id: `${id}-m-${idx}`,
      role: msg.role,
      content: msg.content,
      timestamp: msg.timestamp,
    })),
    subagents: [],
    activeTasks: [],
  };

  sessionsStore.set([newSession, ...sessionsStore.get()]);
  activeSessionIdStore.set(id);
  $activeSliceSessionId.set(id);
  syncSessionToSlice(newSession);
  return id;
}

export function promptImportConversationFile(onImported?: (sessionId: string) => void): void {
  if (typeof document === 'undefined') return;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,.md,.markdown,.txt';
  input.onchange = () => {
    const file = input.files?.[0];
    if (!file) return;
    void file.text().then((raw) => {
      const createdId = importConversationSession(file.name, raw);
      if (createdId) {
        onImported?.(createdId);
      }
    });
  };
  input.click();
}

export async function createNewSessionInWorkspace(
  workspaceId: string,
  workspaceName: string,
  title?: string,
): Promise<string> {
  const sessionTitle = title || `Task in ${workspaceName}`;
  const minted = await mintSessionViaGatewayOrBridge(sessionTitle);
  const key = minted.key;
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
    ...(minted.owner ? { owner: minted.owner } : {}),
  };
  sessionsStore.set([newSession, ...sessionsStore.get()]);
  activeSessionIdStore.set(key);
  $activeSliceSessionId.set(key);
  if (key && getWorkspaceGatewayPort().isLive()) {
    openChatSession(key);
  }
  syncSessionToSlice(newSession);
  return key;
}

/**
 * Forks an existing conversation into a new independent branch session,
 * cloning all messages up to the current point without mutating the source.
 */
export async function branchSession(
  sourceSessionId?: string,
  createSessionId: (title: string) => Promise<string> = createSessionViaGatewayOrBridge,
): Promise<string | null> {
  const targetId = sourceSessionId ?? activeSessionIdStore.get();
  if (!targetId) return null;
  const source = sessionsStore.get().find((s) => s.id === targetId);
  if (!source) return null;

  const branchTitle = source.title.includes('(Branch)')
    ? source.title
    : `${source.title} (Branch)`;
  const key = await createSessionId(branchTitle);
  const now = Date.now();
  const clonedMessages = source.messages.map((msg) => ({ ...msg }));
  // A branch lives where its source lives; a local source minted onto a live
  // gateway takes that gateway's current owner.
  const owner = source.owner ?? currentSessionOwner();

  const branched: WorkspaceSession = {
    id: key,
    title: branchTitle,
    isPinned: false,
    workspaceId: source.workspaceId,
    workspaceName: source.workspaceName,
    cwd: source.cwd,
    statusIndicator: 'blue',
    createdAt: now,
    updatedAt: now,
    messages: clonedMessages,
    subagents: [],
    activeTasks: [],
    ...(owner ? { owner } : {}),
  };

  sessionsStore.set([branched, ...sessionsStore.get()]);
  activeSessionIdStore.set(key);
  $activeSliceSessionId.set(key);
  syncSessionToSlice(branched);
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
  if (!activeWorkspaceStore.get()?.path) {
    activeWorkspaceStore.set(newProject);
  }

  try {
    await desktopBridge.sendIpc(IPC_CHANNELS.WORKSPACE_ADD_PROJECT, { name, path: projectPath });
  } catch (err) {
    rendererLogger.error('[SessionBus] Failed to persist project via IPC:', err);
  }

  await createNewSessionInWorkspace(newProject.id, newProject.name, `Work in ${newProject.name}`);
  return newProject;
}

export async function deleteWorkspaceProject(id: string): Promise<void> {
  const remaining = projectsStore.get().filter((p) => p.id !== id);
  projectsStore.set(remaining);
  if (activeWorkspaceStore.get()?.id === id) {
    activeWorkspaceStore.set(remaining[0] ?? null);
  }
  sessionsStore.set(
    sessionsStore.get().map((s) =>
      s.workspaceId === id ? { ...s, workspaceId: undefined, workspaceName: undefined } : s,
    ),
  );

  try {
    await desktopBridge.sendIpc(IPC_CHANNELS.WORKSPACE_DELETE_PROJECT, { id });
  } catch (err) {
    rendererLogger.error('[SessionBus] Failed to delete project via IPC:', err);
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
    rendererLogger.error('[SessionBus] Failed to open workspace in explorer:', err);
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
    rendererLogger.error('[SessionBus] Failed to open directory dialog:', err);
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
    const targetCwd = cwd || activeWorkspaceStore.get()?.path;
    if (!targetCwd) {
      return {
        exitCode: 1,
        stdout: '',
        stderr: 'No active workspace directory selected.',
        durationMs: 0,
      };
    }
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
export const activeWorkspaceStore = atom<WorkspaceProject | null>(null);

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

export function reorderIdsByDrag(
  currentOrder: readonly string[],
  visibleIds: readonly string[],
  draggedId: string,
  targetId: string,
): string[] {
  if (!draggedId || !targetId || draggedId === targetId) {
    return [...currentOrder];
  }
  const merged: string[] = [];
  const seen = new Set<string>();
  for (const id of currentOrder) {
    if (!seen.has(id)) {
      seen.add(id);
      merged.push(id);
    }
  }
  for (const id of visibleIds) {
    if (!seen.has(id)) {
      seen.add(id);
      merged.push(id);
    }
  }
  const fromIdx = merged.indexOf(draggedId);
  const toIdx = merged.indexOf(targetId);
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return merged;

  const next = [...merged];
  const [moved] = next.splice(fromIdx, 1);
  if (!moved) return merged;
  const insertAt = next.indexOf(targetId);
  if (insertAt < 0) return merged;
  next.splice(fromIdx < toIdx ? insertAt + 1 : insertAt, 0, moved);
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

export function reorderSessionInCustomOrder(
  draggedId: string,
  targetId: string,
  visibleIds: readonly string[],
): void {
  const next = reorderIdsByDrag(customSessionOrderStore.get(), visibleIds, draggedId, targetId);
  customSessionOrderStore.set(next);
  writeStorageJson(STORAGE_KEY_CUSTOM_SESSION_ORDER, next);
  if (sortOrderStore.get() !== 'custom') {
    setSortOrder('custom');
  }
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

export function reorderProjectInCustomOrder(
  draggedId: string,
  targetId: string,
  visibleIds: readonly string[],
): void {
  const next = reorderIdsByDrag(customProjectOrderStore.get(), visibleIds, draggedId, targetId);
  customProjectOrderStore.set(next);
  writeStorageJson(STORAGE_KEY_CUSTOM_PROJECT_ORDER, next);
  if (projectSortOrderStore.get() !== 'custom') {
    setProjectSortOrder('custom');
  }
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

function isAbsoluteDirectoryPath(rawPath: string): boolean {
  const trimmed = rawPath.trim();
  return trimmed.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(trimmed) || trimmed.startsWith('\\\\');
}

function mapProjectRecords(records: readonly ProjectRecord[]): readonly WorkspaceProject[] {
  return records
    .filter((rec) => typeof rec?.path === 'string' && isAbsoluteDirectoryPath(rec.path))
    .map((rec) => ({
      id: rec.id,
      name: rec.name,
      path: rec.path,
      createdAt: rec.createdAt,
    }));
}

export async function loadProjects(): Promise<void> {
  try {
    const records = await desktopBridge.sendIpc<readonly ProjectRecord[]>(
      IPC_CHANNELS.WORKSPACE_LIST_PROJECTS,
    );
    if (!Array.isArray(records)) return;

    const projects = mapProjectRecords(records);
    projectsStore.set(projects);

    const currentActive = activeWorkspaceStore.get();
    if (projects.length === 0) {
      activeWorkspaceStore.set(null);
      return;
    }
    const stillPresent = currentActive
      ? projects.find((p) => p.id === currentActive.id || p.path === currentActive.path)
      : undefined;
    activeWorkspaceStore.set(stillPresent ?? projects[0] ?? null);
  } catch (err: unknown) {
    rendererLogger.warn('[SessionBus] Failed to load workspace projects:', err);
  }
}

export async function initRuntimeSync(): Promise<void> {
  try {
    const projectRecords = await getWorkspaceGatewayPort().listProjects();
    if (projectRecords.length > 0) {
      const mappedProjects = mapProjectRecords(projectRecords);
      projectsStore.set(mappedProjects);
      if (!activeWorkspaceStore.get()?.path && mappedProjects[0]) {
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
    rendererLogger.warn('[SessionBus] Failed to load runtime state from backend:', err);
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
    rendererLogger.error('[SessionBus] Failed to sync model with backend:', err);
  }
}

export async function updateEffortLevel(effort: string): Promise<boolean> {
  const previous = effortLevelStore.get();
  effortLevelStore.set(effort);
  if (desktopBridge.isElectron) {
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
      rendererLogger.error('[SessionBus] Failed to sync effort with backend:', err);
      return false;
    }
  }
  try {
    await fetchGatewayHttpJson('/api/runtime/state', {
      method: 'POST',
      body: JSON.stringify({
        type: 'set-effort',
        effort,
        sessionId: activeSessionIdStore.get(),
      }),
    });
  } catch (err) {
    rendererLogger.warn('[SessionBus] Effort persisted locally; Gateway sync deferred:', err);
  }
  return true;
}

export type PermissionModeSyncResult = {
  readonly status: 'applied' | 'pending_approval' | 'denied';
  readonly mode: string;
  readonly proposalId?: string;
  readonly reasonKey?: string;
};

export const permissionModeUpdateResultStore = atom<PermissionModeSyncResult | null>(null);

function normalizePermissionSyncResponse(raw: unknown, requestedMode: string): PermissionModeSyncResult {
  if (raw === true) {
    return { status: 'applied', mode: requestedMode };
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (obj.status === 'applied' || obj.status === 'pending_approval' || obj.status === 'denied') {
      return {
        status: obj.status,
        mode: typeof obj.mode === 'string' ? obj.mode : requestedMode,
        proposalId: typeof obj.proposalId === 'string' ? obj.proposalId : undefined,
        reasonKey: typeof obj.reasonKey === 'string' ? obj.reasonKey : undefined,
      };
    }
    if (obj.ok === true) {
      return { status: 'applied', mode: requestedMode };
    }
  }
  return { status: 'denied', mode: requestedMode, reasonKey: 'runtime.mode.denied' };
}

export async function updatePermissionModeDetailed(mode: string): Promise<PermissionModeSyncResult> {
  const previous = permissionModeStore.get();
  permissionModeStore.set(mode);
  if (desktopBridge.isElectron) {
    try {
      const raw = await desktopBridge.sendIpc<boolean | PermissionModeSyncResult>(
        IPC_CHANNELS.RUNTIME_SET_PERMISSION,
        {
          mode,
          sessionKey: activeSessionIdStore.get(),
        },
      );
      const outcome = normalizePermissionSyncResponse(raw, mode);
      permissionModeUpdateResultStore.set(outcome);
      if (outcome.status === 'applied') {
        return outcome;
      }
      permissionModeStore.set(previous);
      return outcome;
    } catch (err) {
      permissionModeStore.set(previous);
      const denied: PermissionModeSyncResult = {
        status: 'denied',
        mode,
        reasonKey: 'runtime.mode.sync_failed',
      };
      permissionModeUpdateResultStore.set(denied);
      rendererLogger.error('[SessionBus] Failed to sync permission with backend:', err);
      return denied;
    }
  }
  try {
    const raw = await fetchGatewayHttpJson<PermissionModeSyncResult>('/api/runtime/mode', {
      method: 'POST',
      body: JSON.stringify({
        mode,
        sessionId: activeSessionIdStore.get(),
      }),
    });
    const outcome = normalizePermissionSyncResponse(raw, mode);
    permissionModeUpdateResultStore.set(outcome);
    if (outcome.status !== 'applied') {
      permissionModeStore.set(previous);
    }
    return outcome;
  } catch (err) {
    permissionModeStore.set(previous);
    const denied: PermissionModeSyncResult = {
      status: 'denied',
      mode,
      reasonKey: 'runtime.mode.sync_failed',
    };
    permissionModeUpdateResultStore.set(denied);
    rendererLogger.warn('[SessionBus] Failed to sync permission mode over HTTP:', err);
    return denied;
  }
}

export async function updatePermissionMode(mode: string): Promise<boolean> {
  const outcome = await updatePermissionModeDetailed(mode);
  return outcome.status === 'applied';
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
    rendererLogger.error('[SessionBus] Failed to sync workspace with backend:', err);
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

if (typeof window !== 'undefined') {
  const bindStreamingSync = () => {
    chatStreamingStore?.listen((streaming) => {
      if (!streaming) {
        const sid = chatSessionIdStore.get();
        if (sid) {
          setSessionStreaming(sid, false);
        }
      }
    });
  };
  if (typeof chatStreamingStore?.listen === 'function') {
    bindStreamingSync();
  } else {
    queueMicrotask(bindStreamingSync);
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

  rendererLogger.warn(
    `[SessionBus] patchSession: session not found, patch dropped (sessionId=${sessionId})`,
  );
  return false;
}

export function appendMessageToSession(sessionId: string, message: WorkspaceMessage): void {
  patchSession(sessionId, (session) => ({
    ...session,
    updatedAt: Date.now(),
    lastPromptAt:
      message.role === 'user'
        ? Math.max(session.lastPromptAt ?? 0, message.timestamp)
        : session.lastPromptAt,
    messages: [...session.messages, message],
  }));
  if (message.role === 'assistant') {
    ensureAutoPinnedIfEnabled(sessionId);
  }
}

export function updateAssistantMessageInSession(
  sessionId: string,
  messageId: string,
  updater: (msg: WorkspaceMessage) => WorkspaceMessage,
): void {
  patchSession(sessionId, (session) => ({
    ...session,
    updatedAt: Date.now(),
    messages: session.messages.map((m) => (m.id === messageId ? updater(m) : m)),
  }));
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

/**
 * Failure-carrying message shape read by `TurnFailureCard` consumers
 * (`msg.error` / `msg.errorSurface` in ChatStreamView). `WorkspaceMessage`
 * has no first-class field for these yet, so sinks attach them structurally.
 */
type WorkspaceMessageWithError = WorkspaceMessage & {
  readonly error?: string;
  readonly errorSurface?: ReturnType<typeof inferErrorSurface>;
};

function handleIncomingStreamChunk(chunk: AgentExecutionStreamChunk): void {
  const sessionId = chunk.sessionId;
  const assistantMessageId = streamingAssistantMessageIds.get(sessionId);
  if (!assistantMessageId) {
    rendererLogger.warn(
      `[SessionBus] Dropping stream chunk with no active assistant message (sessionId=${sessionId}, type=${chunk.type})`,
    );
    return;
  }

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
      } else {
        markSessionUnreadFinished(sessionId);
      }
      break;
    }

    case 'error': {
      markUserMessageDeliveryStatus(sessionId, 'failed');
      const rawError = chunk.content ?? '';
      const surface = inferErrorSurface({ errorText: rawError });
      const failureContent = userFacingErrorMessage(surface);
      updateAssistantMessageInSession(sessionId, assistantMessageId, (msg) => ({
        ...msg,
        content: msg.content ? `${msg.content}\n\n${failureContent}` : failureContent,
        deliveryStatus: 'failed',
        // Raw technical detail lives only in the structured fields below;
        // bubble content stays sanitized. `message` is stripped so the
        // failure card falls back to clean catalog copy, not raw text.
        error: rawError,
        errorSurface: { ...surface, message: undefined },
      }) as WorkspaceMessageWithError);
      streamingAssistantMessageIds.delete(sessionId);
      setSessionStreaming(sessionId, false);
      if (isForeground) {
        activeStreamingToolCallsStore.set([]);
        activeThinkingStore.set('');
        finishReasoningTurn();
      } else {
        markSessionFailed(sessionId);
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

/**
 * Outcome of a local prompt dispatch. Callers that historically ignored the
 * return value keep compiling/behaving the same; delivery layers (e.g.
 * DesktopConversationService) may read `ok` to avoid reporting failed
 * sends as accepted. `error` carries the raw technical detail.
 */
export interface DispatchPromptResult {
  readonly ok: boolean;
  readonly status: 'accepted' | 'rejected';
  readonly error?: string;
}

export async function dispatchPromptToSession(
  sessionId: string,
  promptText: string,
  elementContext?: { selector: string; text: string; outerHtml?: string },
  attachments?: readonly ChatAttachment[],
): Promise<DispatchPromptResult | undefined> {
  const trimmed = promptText.trim();
  const hasAttachments = Boolean(attachments && attachments.length > 0);
  if ((!trimmed && !hasAttachments) || !sessionId) return undefined;

  const fullUserContent = elementContext
    ? `[Element Context: ${elementContext.selector} - ${elementContext.text}]\n${trimmed}`
    : trimmed;

  const retryPrompt = trimmed || fullUserContent;
  const userMessage: WorkspaceMessage = {
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    role: 'user',
    content: fullUserContent,
    timestamp: Date.now(),
    deliveryStatus: 'sending',
    retryPrompt,
    ...(hasAttachments ? { attachments } : {}),
  };

  appendMessageToSession(sessionId, userMessage);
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
  const currentSession = allSessions.find((s) => s.id === sessionId);
  let effectiveModelId = selectedModel.id || selectedModel.name;

  if (currentSession?.botId) {
    const bot = botsStore.get().find((b) => b.id === currentSession.botId);
    if (bot?.modelPreference) {
      effectiveModelId = bot.modelPreference;
    }
  }

  startReasoningTurn(`turn-${Date.now()}`, sessionId, effectiveModelId);

  if (getWorkspaceGatewayPort().isLive()) {
    const dispatchedMessageId = userMessage.id;
    setSessionStreaming(sessionId, true);
    try {
      const ambientPreamble = await buildAmbientContextPreambleIfChanged(sessionId);
      const gatewayPayloadContent = ambientPreamble
        ? `${ambientPreamble}\n\n${fullUserContent}`
        : fullUserContent;
      const webSearchEnabled = readSessionWebSearchEnabled(sessionId);
      await sendMessageToGateway(
        sessionId,
        gatewayPayloadContent,
        attachments,
        webSearchEnabled !== undefined ? { webSearchEnabled } : undefined,
      );
      markUserMessageDeliveryStatus(sessionId, 'sent', dispatchedMessageId);
      return { ok: true, status: 'accepted' };
    } catch (err) {
      rendererLogger.error('[SessionBus] Gateway sendSessionMessage failed:', err);
      markUserMessageDeliveryStatus(sessionId, 'failed', dispatchedMessageId);
      setSessionStreaming(sessionId, false);
      const failureKey = roomSendFailureKey(err);
      const isGroupChat = Boolean(
        currentSession?.workspaceId === 'group' ||
          currentSession?.id.startsWith('bot-group-') ||
          botGroupsStore.get().some((g) => g.sessionId === sessionId || g.id === sessionId),
      );
      const userMessage =
        failureKey === 'room.error.needsLeader'
          ? 'This room is set to route only to the lead, but no lead is defined.'
          : failureKey === 'room.rules.error.offline'
            ? 'The gateway is not connected. The message could not be sent.'
            : failureKey === 'room.error.timeout'
              ? isGroupChat
                ? 'The gateway did not answer in time. The room may still be working.'
                : 'The assistant did not answer in time. Please try again.'
              : isGroupChat
                ? 'The message could not be sent to the room.'
                : 'The message could not be sent. Please check your connection or model settings.';
      const rawError = err instanceof Error ? err.message : String(err);
      appendMessageToSession(
        sessionId,
        {
          id: `msg-err-${Date.now()}`,
          role: 'assistant',
          content: userMessage,
          timestamp: Date.now(),
          deliveryStatus: 'failed',
          error: rawError,
          errorSurface: {
            ...inferErrorSurface({ errorText: rawError }),
            message: undefined,
          },
        } as WorkspaceMessageWithError,
      );
      return { ok: false, status: 'rejected', error: rawError };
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
    workspacePath: activeWorkspace?.path ?? '',
    elementContext,
  };

  if (desktopBridge.isElectron) {
    try {
      await desktopBridge.sendIpc(IPC_CHANNELS.AGENT_DISPATCH_PROMPT, payload);
    } catch (err) {
      rendererLogger.error('[SessionBus] Failed to dispatch prompt via IPC:', err);
      const rawError = err instanceof Error ? err.message : String(err);
      handleIncomingStreamChunk({
        sessionId,
        type: 'error',
        content: rawError,
      });
      return { ok: false, status: 'rejected', error: rawError };
    }
    return { ok: true, status: 'accepted' };
  }

  handleIncomingStreamChunk({
    sessionId,
    type: 'error',
    content: 'Desktop runtime bridge unavailable. Prompts require the Electron desktop or Gateway.',
  });
  return {
    ok: false,
    status: 'rejected',
    error: 'Desktop runtime bridge unavailable. Prompts require the Electron desktop or Gateway.',
  };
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

export async function deliverPromptToBot(
  botId: string,
  promptText: string,
  attachments?: readonly ChatAttachment[],
): Promise<void> {
  const trimmed = promptText.trim();
  const hasAttachments = Boolean(attachments && attachments.length > 0);
  if (!trimmed && !hasAttachments) return;

  const sessionId = ensureBotSession(botId);
  await dispatchPromptToSession(sessionId, trimmed, undefined, attachments);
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
      rendererLogger.error('[SessionBus] Failed to interrupt gateway session:', err);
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
      rendererLogger.error('[SessionBus] Failed to resolve approval:', err);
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
      rendererLogger.error('[SessionBus] Failed to reject approval:', err);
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
// CRON JOBS (Dual-Transport: Electron IPC or Real Gateway HTTP /api/cron/*)
// =============================================================================

export interface CronRunHistoryEntry {
  readonly run_id: string;
  readonly run_status: string;
  readonly duration_ms?: number | null;
  readonly delivery_status?: string | null;
  readonly output_preview?: string | null;
  readonly error?: string | null;
  readonly started_at?: number | null;
}

async function requestCronHttp<T>(endpoint: string, init?: RequestInit): Promise<T> {
  const res = await fetchGatewayHttpJson<T>(endpoint, init);
  if (!res.ok || res.data === null) {
    throw new Error(res.error || `Cron request failed (${res.status})`);
  }
  return res.data;
}

export async function listCronJobs(): Promise<readonly CronJob[]> {
  if (desktopBridge.isElectron) return desktopBridge.cronListJobs();
  try {
    return await requestCronHttp<readonly CronJob[]>('/api/cron/jobs');
  } catch {
    return [];
  }
}

export async function getCronJob(jobId: string): Promise<CronJob> {
  if (desktopBridge.isElectron) return desktopBridge.cronGetJob(jobId);
  return requestCronHttp<CronJob>(`/api/cron/jobs/${encodeURIComponent(jobId)}`);
}

export async function createCronJob(payload: CronJobCreatePayload): Promise<CronJob> {
  if (desktopBridge.isElectron) return desktopBridge.cronCreateJob(payload);
  return requestCronHttp<CronJob>('/api/cron/jobs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateCronJob(jobId: string, updates: CronJobUpdates): Promise<CronJob> {
  if (desktopBridge.isElectron) return desktopBridge.cronUpdateJob(jobId, updates);
  return requestCronHttp<CronJob>(`/api/cron/jobs/${encodeURIComponent(jobId)}`, {
    method: 'PUT',
    body: JSON.stringify({ updates }),
  });
}

export async function pauseCronJob(jobId: string): Promise<CronJob> {
  if (desktopBridge.isElectron) return desktopBridge.cronPauseJob(jobId);
  return requestCronHttp<CronJob>(`/api/cron/jobs/${encodeURIComponent(jobId)}/pause`, {
    method: 'POST',
  });
}

export async function resumeCronJob(jobId: string): Promise<CronJob> {
  if (desktopBridge.isElectron) return desktopBridge.cronResumeJob(jobId);
  return requestCronHttp<CronJob>(`/api/cron/jobs/${encodeURIComponent(jobId)}/resume`, {
    method: 'POST',
  });
}

export async function triggerCronJob(jobId: string): Promise<CronJob> {
  if (desktopBridge.isElectron) return desktopBridge.cronTriggerJob(jobId);
  return requestCronHttp<CronJob>(`/api/cron/jobs/${encodeURIComponent(jobId)}/trigger`, {
    method: 'POST',
  });
}

export async function deleteCronJob(jobId: string): Promise<{ ok: boolean }> {
  if (desktopBridge.isElectron) return desktopBridge.cronDeleteJob(jobId);
  return requestCronHttp<{ ok: boolean }>(`/api/cron/jobs/${encodeURIComponent(jobId)}`, {
    method: 'DELETE',
  });
}

export async function listCronJobRuns(jobId: string, limit = 10): Promise<readonly CronRunHistoryEntry[]> {
  const res = await fetchGatewayHttpJson<{ readonly runs?: readonly CronRunHistoryEntry[] }>(
    `/api/cron/jobs/${encodeURIComponent(jobId)}/runs?limit=${limit}`,
  );
  return res.ok && Array.isArray(res.data?.runs) ? res.data.runs : [];
}

export async function listCronDeliveryTargets(): Promise<readonly CronDeliveryTarget[]> {
  if (desktopBridge.isElectron) return desktopBridge.cronDeliveryTargets();
  const res = await requestCronHttp<{ readonly targets?: readonly CronDeliveryTarget[] }>('/api/cron/delivery-targets');
  return res.targets ?? [];
}

export async function getCronBudget(): Promise<CronBudgetOverview> {
  if (desktopBridge.isElectron) return desktopBridge.cronBudget();
  return requestCronHttp<CronBudgetOverview>('/api/cron/budget');
}

/** Resets SessionBus stores cleanly during automated unit tests. */
export function resetSessionBusForTests(): void {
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
  activeWorkspaceStore.set(null);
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
