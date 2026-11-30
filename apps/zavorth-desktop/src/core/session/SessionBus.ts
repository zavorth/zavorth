import { atom, computed } from 'nanostores';
import {
  createTranslator,
  DICTIONARIES,
  type BotSummary,
  type BotGroupSummary,
  type SidebarTab,
} from '@zavorth/ui';
import type { WorkspaceSession, WorkspaceMessage, SubagentSession, WorkspaceProject, ToolCallExecution } from './types.js';
import { mapProjectRecord, mapProjectRecords, normalizeWorkspacePath } from './ProjectCatalog.js';
import type { ClientId, ConversationId, OrgId, SessionSendResult } from '@zavorth/gateway-client-core';
import { desktopBridge } from '../bridge/DesktopBridge.js';
import { conversationMessageId } from '../conversation/ConversationRecordFactory.js';
import {
  flushWorkspaceMessagePersistence,
  forgetWorkspaceSessionPersistence,
  queueWorkspaceMessagePersistence,
} from '../conversation/SessionConversationPersistence.js';
import {
  IPC_CHANNELS,
  CRON_IPC_CHANNELS,
  type ProjectRecord,
  type OpenDirectoryResult,
  type RuntimeStateSnapshotPayload,
  type AgentExecutionStreamChunk,
  type GatewayPromptDispatchPayload,
  type SavedSessionRecord,
  type SavedMessageRecord,
  type CronJob,
  type CronJobCreatePayload,
  type CronJobUpdates,
  type CronDeliveryTarget,
  type CronBudgetOverview,
} from '../../../electron/bridge/IpcContracts.js';
import { isFeatureEnabled } from '../gateway/FeatureFlags.js';
import {
  botsStore as gatewayBotsStore,
  gatewaySessionsStore,
  gatewayGroupsStore,
  loadBotsFromGateway,
  loadSessionsFromGateway,
  createGatewaySession as createRendererGatewaySession,
  chatSessionIdStore,
  openChatSession,
  openGroupChatSession,
  closeChatSession,
} from '../gateway/GatewayStores.js';
import { openSurface } from '../shell/SurfaceBus.js';
import {
  resetSessionTelemetryAndLifecycle,
  rightRailOpenStore,
  rightRailTabStore,
} from '../shell/LayoutBus.js';
import { localeStore } from '../i18n/LocaleBus.js';
import { activeSessionIdStore, selectedConversationStore } from '../conversation/ConversationStore.js';
import { recordConversationHistoryPage } from '../conversation/ConversationHistoryStore.js';

export { activeSessionIdStore } from '../conversation/ConversationStore.js';

export interface ActiveModelConfig {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
}

/**
 * The projects the operator actually has.
 *
 * Starts empty: the list lives in `~/.zavorth/desktop-projects.json` and is
 * read through `WORKSPACE_LIST_PROJECTS`. Until that read answers, the shell
 * has no projects to show, which is the truth — not a reason to invent four.
 */
export const projectsStore = atom<readonly WorkspaceProject[]>([]);

/**
 * Applies a project list that the host actually returned.
 *
 * The active workspace survives a reload when it is still listed; otherwise
 * the first listed project becomes active; otherwise there is no active
 * workspace. No branch of this function invents one.
 */
function applyProjectList(projects: readonly WorkspaceProject[]): void {
  projectsStore.set(projects);

  const current = activeWorkspaceStore.get();
  const stillListed = current
    ? projects.find(
        (project) =>
          project.id === current.id ||
          normalizeWorkspacePath(project.path) === normalizeWorkspacePath(current.path),
      )
    : undefined;
  const next = stillListed ?? projects[0] ?? null;

  if (next?.id !== current?.id || next?.path !== current?.path) {
    activeWorkspaceStore.set(next);
  }
}

/**
 * Reads the operator's project list from the host.
 *
 * A call that answers with something other than an array is not an empty list:
 * it is no answer, and the previously loaded list stays on screen. An empty
 * array is a real answer — the operator has no projects — and clears it.
 */
export async function loadProjects(): Promise<void> {
  try {
    const records = await desktopBridge.sendIpc<readonly ProjectRecord[]>(
      IPC_CHANNELS.WORKSPACE_LIST_PROJECTS,
    );
    if (!Array.isArray(records)) return;

    const projects = mapProjectRecords(records);
    if (projects.length !== records.length) {
      console.warn(
        `Dropped ${records.length - projects.length} workspace project record(s) that did not name an absolute directory.`,
      );
    }
    applyProjectList(projects);
  } catch (err) {
    console.warn('Failed to load the workspace projects:', err);
  }
}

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
  activeSessionIdStore.set(id);
  if (!isFeatureEnabled('FEAT_REAL_CHAT')) return;

  const group = gatewayGroupsStore.get().find((candidate) => candidate.id === id);
  if (group) {
    openGroupChatSession(group.id, group.memberIds);
    return;
  }
  if (chatSessionIdStore.get() !== id) {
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
    console.warn(`Failed to parse metadata for message "${message.id}":`, error);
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
  return {
    id: record.id,
    title: record.title,
    isPinned: record.isPinned,
    workspaceId: record.projectId,
    workspaceName: record.projectId === 'dev-workspace' ? 'DEV WORKSPACE' : undefined,
    statusIndicator: record.isPinned ? 'none' : 'blue',
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    messages: record.messages.map((message) => {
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
    }),
    subagents: [],
    activeTasks: [],
  };
}

let gatewaySessionsUnsubscribe: (() => void) | null = null;

function mapGatewaySessionsWithCache(
  gatewaySessions: readonly {
    readonly id: string;
    readonly title?: string;
    readonly status?: string;
    readonly createdAt: number;
    readonly updatedAt: number;
  }[],
  records: readonly SavedSessionRecord[],
): WorkspaceSession[] {
  const existingById = new Map(sessionsStore.get().map((session) => [session.id, session]));
  const cached = new Map(records.map((record) => [record.id, record]));
  return gatewaySessions.map((summary): WorkspaceSession => {
    const id = summary.id as string;
    const existing = existingById.get(id);
    const record = cached.get(id);
    return {
      id,
      title: summary.title || existing?.title || record?.title || 'Session',
      isPinned: existing?.isPinned ?? record?.isPinned ?? false,
      workspaceId: existing?.workspaceId ?? record?.projectId,
      workspaceName: existing?.workspaceName,
      statusIndicator: summary.status === 'active' ? 'blue' : 'none',
      createdAt: summary.createdAt,
      updatedAt: summary.updatedAt,
      messages: existing?.messages.length
        ? existing.messages
        : record
          ? mapRecordToSession(record).messages
          : [],
      subagents: existing?.subagents ?? [],
      activeTasks: existing?.activeTasks ?? [],
    };
  });
}

/**
 * Loads the sessions the gateway owns.
 *
 * The roster comes from the gateway; the local database only keeps the
 * transcript the desktop received, so the two never disagree about which
 * sessions exist.
 */
export async function initializeSessionsFromDatabase(): Promise<void> {
  if (isFeatureEnabled('FEAT_REAL_SESSIONS')) {
    const [records] = await Promise.all([
      desktopBridge.sessionListAll(),
      loadSessionsFromGateway(),
    ]);
    recordSavedSessionHistory(records);
    const mappedSessions = mapGatewaySessionsWithCache(gatewaySessionsStore.get(), records);
    sessionsStore.set(mappedSessions);
    selectAvailableSession(mappedSessions);
    if (!gatewaySessionsUnsubscribe) {
      gatewaySessionsUnsubscribe = gatewaySessionsStore.listen((nextGatewaySessions) => {
        const reconciled = mapGatewaySessionsWithCache(nextGatewaySessions, records);
        sessionsStore.set(reconciled);
        selectAvailableSession(reconciled);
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
    const sessions = gatewaySessions.map((summary): WorkspaceSession => {
      const record = cached.get(summary.key);
      return {
        id: summary.key,
        title: summary.title || record?.title || 'Session',
        isPinned: record?.isPinned ?? false,
        workspaceId: record?.projectId,
        statusIndicator: summary.running ? 'blue' : 'none',
        createdAt: summary.createdAt,
        updatedAt: summary.updatedAt,
        messages: record ? mapRecordToSession(record).messages : [],
        subagents: [],
        activeTasks: [],
      };
    });
    sessionsStore.set(sessions);
    selectAvailableSession(sessions);
  } catch (err) {
    console.warn('Failed to load the gateway sessions:', err);
  }
}

function selectAvailableSession(sessions: readonly WorkspaceSession[]): void {
  const activeId = activeSessionIdStore.get();
  const isRoom = selectedConversationStore.get()?.kind === 'channel';
  const isBot = botSessionsStore.get().some((session) => session.id === activeId);
  if (!isRoom && !isBot && !sessions.some((session) => session.id === activeId)) {
    const firstId = sessions[0]?.id;
    if (firstId) {
      setActiveSession(firstId);
    } else {
      activeSessionIdStore.set('');
    }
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
    })
  );
  if (updatedSession) {
    
    void desktopBridge.sessionUpdateMeta({ sessionId: id, title: newTitle });
  }
}

export function deleteSession(id: string): void {
  const current = sessionsStore.get();
  const next = current.filter((s) => s.id !== id);
  sessionsStore.set(next);
  if (activeSessionIdStore.get() === id && next.length > 0) {
    const firstRemaining = next[0];
    if (firstRemaining) {
      activeSessionIdStore.set(firstRemaining.id);
    }
  }
  forgetWorkspaceSessionPersistence(id);
  void desktopBridge.sessionDelete(id);
}

// The local agent list. It starts empty and only grows from an explicit
// operator action; the gateway list is what the shell renders by default.
export const legacyBotsStore = atom<readonly BotSummary[]>([]);

// Unified bots store — gateway data when FEAT_REAL_BOTS is enabled (real bots
// or an honest empty list), local data otherwise.
export const botsStore = computed([legacyBotsStore, gatewayBotsStore], (legacy: readonly BotSummary[], gateway: readonly BotSummary[]): readonly BotSummary[] => {
  if (isFeatureEnabled('FEAT_REAL_BOTS')) {
    return gateway;
  }
  return legacy;
});

export const activeSidebarTabStore = atom<SidebarTab>('sessions');

export function setSidebarTab(tab: SidebarTab): void {
  activeSidebarTabStore.set(tab);
}

/**
 * Loads bots from gateway when FEAT_REAL_BOTS is enabled.
 * Call this during app initialization.
 */
export async function loadBots(): Promise<void> {
  if (isFeatureEnabled('FEAT_REAL_BOTS')) {
    await loadBotsFromGateway();
  }
}

/**
 * Returns the session an agent answers in, creating it when needed.
 *
 * An agent owns exactly one session: the conversation the user has with it.
 * The session is backed by the gateway whenever the gateway is reachable, so
 * the agent answers for real; without a gateway the session stays local and
 * the failure is reported in the transcript instead of being hidden.
 */
export function ensureBotSession(botId: string): string {
  const existing = botSessionsStore.get().find((session) => session.botId === botId);
  if (existing) return existing.id;

  const botList = botsStore.get();
  const bot = botList.find((entry) => entry.id === botId);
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
  return sessionId;
}

/** The opening line that tells an agent who it is. */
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

/** Bot currently being edited in BotCreatorView (null when forging a new bot) */
export const editingBotStore = atom<BotSummary | null>(null);

export function openBotEditor(bot: BotSummary): void {
  editingBotStore.set(bot);
  openSurface('bots');
}

export function openBotCreator(): void {
  editingBotStore.set(null);
  openSurface('bots');
}

/**
 * Opens the conversation with an agent and brings it to the foreground.
 *
 * The agent's model preference travels with the dispatch, where the gateway
 * resolves it against its catalogue. It is not written into the composer's
 * selection: a free-text preference is not a model id, and guessing one from
 * its name would put a model the operator never chose on screen.
 */
export function spawnBotSession(botId: string): string {
  selectedBotIdStore.set(botId);
  const sessionId = ensureBotSession(botId);
  // A direct agent conversation is not a room. Leave no room context behind.
  closeChatSession();
  activeSessionIdStore.set(sessionId);
  return sessionId;
}

// =============================================================================
// MULTI-AGENT GROUPS & CHANNELS (Real Collaborative Pods)
// =============================================================================

export const localGroupsStore = atom<readonly BotGroupSummary[]>([]);

// Unified groups store — gateway session groups when FEAT_REAL_BOTS is
// enabled (real groups or an honest empty list), local data otherwise.
export const botGroupsStore = computed([localGroupsStore, gatewayGroupsStore], (local: readonly BotGroupSummary[], gateway: readonly BotGroupSummary[]): readonly BotGroupSummary[] => {
  if (isFeatureEnabled('FEAT_REAL_BOTS')) {
    return gateway;
  }
  return local;
});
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
  // Gateway rooms have a group id, not a synthetic member session. Never put
  // a placeholder transcript or a member session id into the persisted store.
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
  return sessionId;
}

export function spawnBotGroupSession(groupId: string): string {
  selectedGroupIdStore.set(groupId);
  selectedBotIdStore.set(null);
  const group = botGroupsStore.get().find((g) => g.id === groupId);
  if (!group) throw new Error(`Unknown bot group: ${groupId}`);

  if (isFeatureEnabled('FEAT_REAL_BOTS')) {
    openGroupChatSession(group.id, group.memberIds);
    activeSessionIdStore.set(group.id);
    return group.id;
  }

  const sessionId = ensureBotGroupSession(group);
  activeSessionIdStore.set(sessionId);
  return sessionId;
}

export function createBotGroup(title: string, memberIds: string[], leaderId?: string): BotGroupSummary {
  const groupId =
    title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') ||
    `group-${Date.now().toString(36)}`;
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

// Expose programmatic natural-language bot & group creation for coordinator agents
if (typeof window !== 'undefined') {
  (window as any).zavorthBotsApi = {
    createBot: (bot: BotSummary) => {
      saveBot(bot);
      return bot;
    },
    createGroup: (title: string, memberIds: string[], leaderId?: string) =>
      createBotGroup(title, memberIds, leaderId),
    listBots: () => botsStore.get(),
    listGroups: () => botGroupsStore.get() ?? [],
  };
}

export function addBotToSwarm(botId: string): void {
  const botList = botsStore.get();
  const bot = botList.find((b) => b.id === botId);
  if (!bot) return;

  const activeId = activeSessionIdStore.get();
  const subagent: SubagentSession = {
    id: `subagent-${bot.id}-${Date.now()}`,
    parentSessionId: activeId,
    name: bot.name,
    role: bot.role,
    status: 'running',
    unreadCount: 0,
    branchName: bot.isolationMode === 'temp-worktree' ? `agent/${bot.id}-${Date.now().toString(36)}` : undefined,
  };

  const current = sessionsStore.get();
  sessionsStore.set(
    current.map((session) => {
      if (session.id !== activeId) return session;
      return {
        ...session,
        subagents: [...session.subagents, subagent],
        updatedAt: Date.now(),
      };
    })
  );
}

export function saveBot(bot: BotSummary): void {
  const current = legacyBotsStore.get();
  const exists = current.some((b) => b.id === bot.id);
  if (exists) {
    legacyBotsStore.set(current.map((b) => (b.id === bot.id ? bot : b)));
    // Also update any active bot session title and metadata
    const currentSessions = botSessionsStore.get();
    botSessionsStore.set(
      currentSessions.map((s) => {
        if (s.botId === bot.id) {
          return {
            ...s,
            title: bot.name,
            workspaceName: bot.name,
            updatedAt: Date.now(),
          };
        }
        return s;
      })
    );
  } else {
    legacyBotsStore.set([bot, ...current]);
  }
}

export function deleteBot(botId: string): void {
  const current = legacyBotsStore.get();
  legacyBotsStore.set(current.filter((b) => b.id !== botId));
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
  const current = sessionsStore.get();
  let updatedSession: WorkspaceSession | null = null;
  sessionsStore.set(
    current.map((session) => {
      if (session.id !== id) return session;
      updatedSession = {
        ...session,
        isPinned: !session.isPinned,
      };
      return updatedSession;
    })
  );
  if (updatedSession) {
    
  }
}

export function addMessageToActiveSession(message: WorkspaceMessage): void {
  const activeId = activeSessionIdStore.get();
  if (!activeId) return;
  appendMessageToSession(activeId, message);
}

/**
 * Opens a session in the gateway and keeps it in the desktop's transcript cache.
 *
 * The gateway owns the session; the key it returns is the session's identity
 * on the wire, and the desktop never invents one.
 */
export async function createNewSession(title = 'New Session'): Promise<string> {
  const key = await createGatewaySession(title);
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
  
  return key;
}

export async function createNewSessionInWorkspace(
  workspaceId: string,
  workspaceName: string,
  title?: string,
): Promise<string> {
  const sessionTitle = title || `Task in ${workspaceName}`;
  const key = await createGatewaySession(sessionTitle);
  const newSession: WorkspaceSession = {
    id: key,
    title: sessionTitle,
    isPinned: false,
    workspaceId,
    workspaceName,
    statusIndicator: 'blue',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [],
    subagents: [],
    activeTasks: [],
  };
  sessionsStore.set([newSession, ...sessionsStore.get()]);
  activeSessionIdStore.set(key);
  
  return key;
}

/** Creates a session on the same Gateway connection used for message delivery. */
async function createGatewaySession(title: string): Promise<string> {
  const key = await createRendererGatewaySession(title);
  if (!key) {
    throw new Error('The gateway created no session.');
  }
  return key;
}

/**
 * Adds a project through the host, then re-reads the list.
 *
 * The record the store holds is the record the host persisted, not a copy the
 * renderer made up: the id the operator will see in the next run is the one the
 * host returned now.
 */
export async function addWorkspaceProject(
  name: string,
  projectPath: string,
): Promise<WorkspaceProject> {
  const record = await desktopBridge.sendIpc<ProjectRecord | null>(
    IPC_CHANNELS.WORKSPACE_ADD_PROJECT,
    { name, path: projectPath },
  );
  const project = mapProjectRecord(record);
  if (!project) {
    throw new Error('The host did not return a usable project record.');
  }

  await loadProjects();
  activeWorkspaceStore.set(project);

  // Create an initial session in this workspace.
  void createNewSessionInWorkspace(
    project.id,
    project.name,
    `Initial work in ${project.name}`,
  );
  return project;
}

export async function deleteWorkspaceProject(id: string): Promise<void> {
  try {
    await desktopBridge.sendIpc(IPC_CHANNELS.WORKSPACE_DELETE_PROJECT, { id });
  } catch (err) {
    // A failed delete is reported, not hidden behind a local removal that the
    // next read would undo.
    console.error('Failed to delete project via IPC:', err);
    return;
  }

  // The list is whatever the host now holds.
  await loadProjects();

  sessionsStore.set(
    sessionsStore.get().map((s) => (s.workspaceId === id ? { ...s, workspaceId: undefined, workspaceName: undefined } : s))
  );
}

export function copyProjectNameToClipboard(name: string): void {
  if (navigator.clipboard) {
    void navigator.clipboard.writeText(name);
  }
}

export async function openWorkspaceInExplorer(folderPath: string): Promise<boolean> {
  try {
    return await desktopBridge.sendIpc<boolean>(IPC_CHANNELS.WORKSPACE_OPEN_EXPLORER, { path: folderPath });
  } catch {
    return false;
  }
}

/**
 * Asks the operator for a folder.
 *
 * The title of the native dialog is written by the caller, in the language the
 * operator reads: the bridge does not know the language, and a native dialog
 * that says something else is a dialog the operator has to translate in their
 * head.
 *
 * @param title - The title of the native dialog.
 * @returns The project that was opened, or `null` when nothing was chosen.
 */
export async function promptOpenProjectFolder(title?: string): Promise<WorkspaceProject | null> {
  try {
    const result = await desktopBridge.sendIpc<OpenDirectoryResult>(
      IPC_CHANNELS.WORKSPACE_OPEN_DIALOG,
      title ? { title } : undefined,
    );
    if (!result || result.canceled || !result.path) {
      return null;
    }
    const name = result.name || result.path.split(/[\\/]/).filter(Boolean).pop() || 'New Workspace';
    return await addWorkspaceProject(name, result.path);
  } catch (err) {
    console.error('Failed to open directory dialog:', err);
    return null;
  }
}

export interface TerminalRunOutput {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly durationMs: number;
}

export async function executeTerminalCommand(command: string, cwd?: string): Promise<TerminalRunOutput> {
  const targetCwd = cwd ?? activeWorkspaceStore.get()?.path;
  if (!targetCwd) {
    return {
      exitCode: 1,
      stdout: '',
      stderr: 'No workspace is selected. Open a project before running a command.',
      durationMs: 0,
    };
  }

  try {
    const res = await desktopBridge.sendIpc<TerminalRunOutput>(IPC_CHANNELS.TERMINAL_EXECUTE, {
      command,
      cwd: targetCwd,
    });
    if (res) return res;
    return {
      exitCode: 0,
      stdout: `[Host execution ready at ${targetCwd}]`,
      stderr: '',
      durationMs: 8,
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
// REACTIVE RUNTIME BACKEND STATE (Zero Simulation)
// The Gateway owns every value below; the desktop mirrors what it published.
// =============================================================================

/** The model the gateway published for the active session, when it published one. */
export const selectedModelStore = atom<ActiveModelConfig | null>(null);

/**
 * The thinking level the gateway holds for the active session.
 *
 * The value belongs to the gateway's canonical vocabulary; the composer shows
 * its own wording for it. `null` means the gateway has not answered yet.
 */
export const effortLevelStore = atom<string | null>(null);

/** The permission mode the gateway published, when it published one. */
export const permissionModeStore = atom<string | null>(null);

/** The project the operator is working in, when one was loaded and selected. */
export const activeWorkspaceStore = atom<WorkspaceProject | null>(null);

export const groupByStore = atom<'project' | 'none'>('project');
export const sortOrderStore = atom<'updated' | 'title'>('updated');
export const autoPinStore = atom<boolean>(false);
export const showArchivedOnlyStore = atom<boolean>(false);

export function toggleGroupBy(): void {
  groupByStore.set(groupByStore.get() === 'project' ? 'none' : 'project');
}

export function toggleSortOrder(): void {
  sortOrderStore.set(sortOrderStore.get() === 'updated' ? 'title' : 'updated');
}

export function toggleAutoPin(): void {
  autoPinStore.set(!autoPinStore.get());
}

export function toggleArchivedOnly(): void {
  showArchivedOnlyStore.set(!showArchivedOnlyStore.get());
}

export function markAllSessionsAsRead(): void {
  sessionsStore.set(
    sessionsStore.get().map((s) => ({
      ...s,
      statusIndicator: 'none' as const,
    }))
  );
}

export async function initRuntimeSync(): Promise<void> {
  try {
    // The gateway's workspace is resolved against the real list, so the list
    // must exist before the snapshot is applied.
    await loadProjects();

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
        // The gateway owns the level; the desktop stores the value it sent.
        effortLevelStore.set(state.effort.level.toLowerCase());
      }
      if (state.permissionsMode) {
        permissionModeStore.set(state.permissionsMode);
      }
      if (state.workspace?.path) {
        const workspacePath = state.workspace.path;
        const found = projectsStore
          .get()
          .find(
            (project) =>
              project.id === state.workspace.id ||
              normalizeWorkspacePath(project.path) === normalizeWorkspacePath(workspacePath),
          );
        if (found) {
          activeWorkspaceStore.set(found);
        } else {
          console.warn(
            `The gateway named a workspace that is not in the project list: ${workspacePath}`,
          );
          activeWorkspaceStore.set(null);
        }
      }
    }

    // Load bots from gateway when FEAT_REAL_BOTS is enabled
    await loadBots();

    // Initialize & sync sessions from persistent SQLite store
    await initializeSessionsFromDatabase();
  } catch (err) {
    console.warn('Failed to load runtime state from backend:', err);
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
    console.error('Failed to sync model with backend:', err);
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
    console.error('Failed to sync effort with backend:', err);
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
    console.error('Failed to sync permission with backend:', err);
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
    console.error('Failed to sync workspace with backend:', err);
  }
}

// =============================================================================
// STREAMING GATEWAY STATE & DISPATCHER (Priority 1)
// =============================================================================

/**
 * The sessions that have a turn in flight.
 *
 * More than one session can stream at the same time: a message addressed to
 * another agent starts a turn there while the foreground keeps its own. The
 * foreground state is derived from this set, so a background turn never
 * steals the composer's attention.
 */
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

/** The assistant message each streaming session is writing into. */
const streamingAssistantMessageIds = new Map<string, string>();

/** Records that a session started or stopped a turn. */
function setSessionStreaming(sessionId: string, streaming: boolean): void {
  const current = streamingSessionIdsStore.get();
  const alreadyStreaming = current.includes(sessionId);

  if (streaming === alreadyStreaming) return;

  streamingSessionIdsStore.set(
    streaming ? [...current, sessionId] : current.filter((id) => id !== sessionId),
  );
}

/**
 * Rewrites a session wherever it lives.
 *
 * A session is either a workspace session or a bot session; the caller never
 * has to know which store owns it.
 */
function patchSession(
  sessionId: string,
  patch: (session: WorkspaceSession) => WorkspaceSession,
): boolean {
  const sessions = sessionsStore.get();
  const sessionIndex = sessions.findIndex((session) => session.id === sessionId);
  if (sessionIndex >= 0) {
    sessionsStore.set(
      sessions.map((session, index) => (index === sessionIndex ? patch(session) : session)),
    );
    return true;
  }

  const botSessions = botSessionsStore.get();
  const botIndex = botSessions.findIndex((session) => session.id === sessionId);
  if (botIndex >= 0) {
    botSessionsStore.set(
      botSessions.map((session, index) => (index === botIndex ? patch(session) : session)),
    );
    return true;
  }

  return false;
}

/** Appends a message to a session, wherever it lives. */
export function appendMessageToSession(
  sessionId: string,
  message: WorkspaceMessage,
  clientId?: ClientId,
): void {
  const patched = patchSession(sessionId, (session) => ({
    ...session,
    updatedAt: Date.now(),
    messages: [...session.messages, message],
  }));
  if (!patched) return;
  const session = findWorkspaceSession(sessionId);
  if (session) void queueWorkspaceMessagePersistence(session, message, clientId);
}

export function updateAssistantMessageInSession(
  sessionId: string,
  messageId: string,
  updater: (msg: WorkspaceMessage) => WorkspaceMessage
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

function findWorkspaceSession(sessionId: string): WorkspaceSession | undefined {
  return sessionsStore.get().find((session) => session.id === sessionId)
    ?? botSessionsStore.get().find((session) => session.id === sessionId);
}

function handleIncomingStreamChunk(chunk: AgentExecutionStreamChunk): void {
  const sessionId = chunk.sessionId;
  const assistantMessageId = streamingAssistantMessageIds.get(sessionId);
  if (!assistantMessageId) return;

  const isForeground = sessionId === activeSessionIdStore.get();

  switch (chunk.type) {
    case 'thought-delta': {
      const newThoughts = (activeThinkingStore.get() + chunk.content).trimStart();
      if (isForeground) activeThinkingStore.set(newThoughts);
      updateAssistantMessageInSession(sessionId, assistantMessageId, (msg) => ({
        ...msg,
        thoughts: newThoughts,
      }));
      break;
    }

    case 'tool-call': {
      const toolCall: ToolCallExecution = {
        id: (chunk.metadata?.toolCallId as string) || `tc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        toolName: chunk.content,
        args: (chunk.metadata?.args as Record<string, unknown>) || {},
        status: 'running',
      };
      const updatedTools = [...activeStreamingToolCallsStore.get(), toolCall];
      if (isForeground) activeStreamingToolCallsStore.set(updatedTools);
      updateAssistantMessageInSession(sessionId, assistantMessageId, (msg) => ({
        ...msg,
        toolCalls: updatedTools,
      }));
      break;
    }

    case 'tool-result': {
      const durationMs = typeof chunk.metadata?.durationMs === 'number' ? chunk.metadata.durationMs : 140;
      const updatedTools = activeStreamingToolCallsStore.get().map((tc) => {
        if (tc.status === 'running') {
          return {
            ...tc,
            status: 'success' as const,
            result: chunk.content,
            durationMs,
          };
        }
        return tc;
      });
      if (isForeground) activeStreamingToolCallsStore.set(updatedTools);
      updateAssistantMessageInSession(sessionId, assistantMessageId, (msg) => ({
        ...msg,
        toolCalls: updatedTools,
      }));
      break;
    }

    case 'text-delta': {
      updateAssistantMessageInSession(sessionId, assistantMessageId, (msg) => ({
        ...msg,
        content: msg.content + chunk.content,
      }));
      if (isForeground) currentTurnTokensStore.set(currentTurnTokensStore.get() + 1);
      break;
    }

    case 'finish': {
      streamingAssistantMessageIds.delete(sessionId);
      setSessionStreaming(sessionId, false);
      if (isForeground) {
        activeStreamingToolCallsStore.set([]);
        activeThinkingStore.set('');
      }
      break;
    }

    case 'error': {
      updateAssistantMessageInSession(sessionId, assistantMessageId, (msg) => ({
        ...msg,
        content: msg.content ? `${msg.content}\n\n[Error: ${chunk.content}]` : `[Error: ${chunk.content}]`,
      }));
      streamingAssistantMessageIds.delete(sessionId);
      setSessionStreaming(sessionId, false);
      if (isForeground) {
        activeStreamingToolCallsStore.set([]);
        activeThinkingStore.set('');
      }
      break;
    }
  }
}

// Register IPC stream listener once
if (typeof window !== 'undefined') {
  desktopBridge.onIpc<AgentExecutionStreamChunk>(IPC_CHANNELS.AGENT_STREAM_EVENT, (chunk) => {
    handleIncomingStreamChunk(chunk);
  });
}

/**
 * Sends a prompt to a session.
 *
 * The session owns the turn: the user message, the assistant placeholder and
 * the stream that fills it. A session other than the active one may stream at
 * the same time — that is how a message addressed to another agent is
 * delivered without taking the foreground away.
 */
export async function dispatchPromptToSession(
  sessionId: string,
  promptText: string,
  elementContext?: { selector: string; text: string; outerHtml?: string },
  clientId?: ClientId,
): Promise<SessionSendResult> {
  const trimmed = promptText.trim();
  if (!trimmed || !sessionId) return { ok: false, sessionId, status: 'rejected' };

  const fullUserContent = elementContext
    ? `[Element Context: ${elementContext.selector} - ${elementContext.text}]\n${trimmed}`
    : trimmed;
  const userMessageId = clientId
    ? conversationMessageId(clientId)
    : `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  appendMessageToSession(sessionId, {
    id: userMessageId,
    role: 'user',
    content: fullUserContent,
    timestamp: Date.now(),
  }, clientId);

  const assistantId = `msg-asst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  streamingAssistantMessageIds.set(sessionId, assistantId);
  setSessionStreaming(sessionId, true);

  const isForeground = sessionId === activeSessionIdStore.get();
  if (isForeground) {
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

  const selectedModel = selectedModelStore.get();
  const effort = effortLevelStore.get() ?? undefined;
  const mode = permissionModeStore.get() ?? undefined;
  const activeWorkspace = activeWorkspaceStore.get();

  // If this session belongs to an agent, enforce that agent's model preference
  const allSessions = [...sessionsStore.get(), ...botSessionsStore.get()];
  const currentSession = allSessions.find((s) => s.id === sessionId);
  let effectiveModelId = selectedModel?.name || selectedModel?.id;

  if (currentSession?.botId) {
    const botList = botsStore.get();
    const bot = botList.find((b) => b.id === currentSession.botId);
    if (bot?.modelPreference) {
      effectiveModelId = bot.modelPreference;
    }
  }

  const payload: GatewayPromptDispatchPayload = {
    sessionId,
    prompt: trimmed,
    modelId: effectiveModelId,
    effort,
    permissionsMode: mode,
    workspacePath: activeWorkspace?.path,
    elementContext,
  };

  if (desktopBridge.isElectron) {
    try {
      await flushWorkspaceMessagePersistence(sessionId);
      const receipt = await desktopBridge.sendIpc<{ ok: boolean }>(IPC_CHANNELS.AGENT_DISPATCH_PROMPT, payload);
      const accepted = receipt?.ok === true;
      if (!accepted) {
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
      console.error('Failed to dispatch prompt via IPC:', err);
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
    content: 'Desktop runtime bridge unavailable. Zavorth prompts require the Electron desktop environment.',
  });
  return { ok: false, sessionId, messageId: userMessageId, status: 'rejected' };
}

/** Sends a prompt to the active session. */
export async function dispatchPromptToAgent(
  promptText: string,
  elementContext?: { selector: string; text: string; outerHtml?: string }
): Promise<void> {
  const activeId = activeSessionIdStore.get();
  if (!activeId) return;
  await dispatchPromptToSession(activeId, promptText, elementContext);
}

/**
 * Delivers a message to an agent.
 *
 * The agent answers in its own session, with its own identity. The foreground
 * keeps the focus: a message addressed to another agent never navigates away
 * from the conversation the user is reading.
 */
export async function deliverPromptToBot(
  botId: string,
  promptText: string,
  clientId?: ClientId,
): Promise<SessionSendResult> {
  const trimmed = promptText.trim();
  if (!trimmed) return { ok: false, sessionId: '', status: 'rejected' };

  const sessionId = await ensureBotSession(botId);
  return dispatchPromptToSession(sessionId, trimmed, undefined, clientId);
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

  if (desktopBridge.isElectron) {
    void desktopBridge.sendIpc(IPC_CHANNELS.GATEWAY_CANCEL_PROMPT, { sessionId: activeSessionId });
  }
}

export function approvePendingRequest(sessionId: string, approvalId: string): void {
  const current = sessionsStore.get();
  const updated = current.map((s) => {
    if (s.id !== sessionId) return s;
    return {
      ...s,
      messages: s.messages.map((m) => {
        if (m.approvalRequest?.id === approvalId) {
          return {
            ...m,
            approvalRequest: {
              ...m.approvalRequest,
              status: 'approved' as const,
            },
          };
        }
        return m;
      }),
    };
  });
  sessionsStore.set(updated);
}

export function rejectPendingRequest(sessionId: string, approvalId: string, reason?: string): void {
  const current = sessionsStore.get();
  const updated = current.map((s) => {
    if (s.id !== sessionId) return s;
    return {
      ...s,
      messages: s.messages.map((m) => {
        if (m.approvalRequest?.id === approvalId) {
          return {
            ...m,
            approvalRequest: {
              ...m.approvalRequest,
              status: 'rejected' as const,
              decisionReason: reason,
            },
          };
        }
        return m;
      }),
    };
  });
  sessionsStore.set(updated);
}

export function deferPendingRequest(sessionId: string, approvalId: string): void {
  const current = sessionsStore.get();
  const updated = current.map((s) => {
    if (s.id !== sessionId) return s;
    return {
      ...s,
      messages: s.messages.map((m) => {
        if (m.approvalRequest?.id === approvalId) {
          return {
            ...m,
            approvalRequest: {
              ...m.approvalRequest,
              status: 'deferred' as const,
            },
          };
        }
        return m;
      }),
    };
  });
  sessionsStore.set(updated);
}

export function feedbackPendingRequest(sessionId: string, approvalId: string, feedback: string): void {
  rejectPendingRequest(sessionId, approvalId, feedback);
  void dispatchPromptToAgent(feedback);
}

/** ============================================================================
 * CRON — reuses the legacy `src/api/cron.ts` contract via IPC.
 * No new store: cron jobs are fetched on demand and exposed through functions.
 * No new tile: surfaces can call these functions directly.
 * ============================================================================ */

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
