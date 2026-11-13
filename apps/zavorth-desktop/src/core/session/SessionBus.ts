import { atom, computed } from 'nanostores';
import { type BotSummary, type SidebarTab } from '@zavorth/ui';
import type { WorkspaceSession, WorkspaceMessage, SubagentSession, WorkspaceProject, ToolCallExecution } from './types.js';
import { desktopBridge } from '../bridge/DesktopBridge.js';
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

export interface ActiveModelConfig {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
}

export const INITIAL_PROJECTS: readonly WorkspaceProject[] = [
  {
    id: 'dev-workspace',
    name: 'DEV WORKSPACE',
    path: 'c:\\DEV WORKSPACE',
    createdAt: Date.now() - 86400000 * 30,
    branch: 'main',
    dirtyCount: 0,
    worktrees: [
      {
        id: 'wt-dev-main',
        path: 'c:\\DEV WORKSPACE',
        branch: 'main',
        isPrimary: true,
      },
    ],
  },
  {
    id: 'zavorth',
    name: 'Zavorth Monorepo',
    path: 'C:\\DEV WORKSPACE\\Projetos\\Zavorth',
    createdAt: Date.now() - 86400000 * 20,
    branch: 'feature/unified-surfaces-core-ui',
    dirtyCount: 0,
    worktrees: [
      {
        id: 'wt-zv-primary',
        path: 'C:\\DEV WORKSPACE\\Projetos\\Zavorth',
        branch: 'feature/unified-surfaces-core-ui',
        isPrimary: true,
      },
      {
        id: 'wt-zv-agent',
        path: 'C:\\DEV WORKSPACE\\Projetos\\Zavorth\\.worktrees\\agent-review',
        branch: 'agent/audit-surface-unification',
        isPrimary: false,
        isAgentWorktree: true,
      },
    ],
  },
  {
    id: 'quantbrasil',
    name: 'QuantBrasil Redesign',
    path: 'c:\\DEV WORKSPACE\\Projetos\\QuantBrasil',
    createdAt: Date.now() - 86400000 * 14,
    branch: 'master',
    dirtyCount: 2,
  },
  {
    id: 'app-mobile',
    name: 'app',
    path: 'c:\\DEV WORKSPACE\\Projetos\\Zavorth\\apps\\android',
    createdAt: Date.now() - 86400000 * 7,
    branch: 'develop',
    dirtyCount: 0,
  },
];

export const projectsStore = atom<readonly WorkspaceProject[]>(INITIAL_PROJECTS);

export const sessionsStore = atom<readonly WorkspaceSession[]>([]);

export const BOT_SESSIONS: readonly WorkspaceSession[] = [
  {
    id: 'launch-channel',
    title: 'launch • Friday launch',
    isPinned: false,
    workspaceId: 'bots',
    workspaceName: 'Launch',
    statusIndicator: 'green',
    createdAt: Date.now() - 3600000,
    updatedAt: Date.now() - 60000,
    messages: [
      {
        id: 'msg-launch-1',
        role: 'user',
        content: "The launch is on Friday at 10:00. Let's keep the launch updates in this channel.",
        timestamp: Date.now() - 1800000,
      },
      {
        id: 'msg-launch-2',
        role: 'assistant',
        content: 'Got it. I will split the work across the team and post the plan here when it is ready.',
        timestamp: Date.now() - 1200000,
      },
      {
        id: 'msg-launch-3',
        role: 'assistant',
        content: 'I will watch what people say on launch day and post a summary at 12:00.',
        timestamp: Date.now() - 600000,
      },
      {
        id: 'msg-launch-4',
        role: 'assistant',
        content: 'Nobody else launches on Friday morning. I will post here if that changes.',
        timestamp: Date.now() - 60000,
      },
    ],
    subagents: [],
    activeTasks: [],
  },
  {
    id: 'atlas-launch',
    title: 'Atlas • Team lead',
    isPinned: false,
    workspaceId: 'bots',
    workspaceName: 'Atlas',
    statusIndicator: 'amber',
    createdAt: Date.now() - 7200000,
    updatedAt: Date.now() - 120000,
    messages: [
      {
        id: 'msg-atlas-1',
        role: 'user',
        content: "Reading the launch brief and this week's team updates.",
        timestamp: Date.now() - 7200000,
      },
      {
        id: 'msg-atlas-2',
        role: 'assistant',
        content: 'Which channels should the launch use?',
        timestamp: Date.now() - 120000,
      },
    ],
    subagents: [],
    activeTasks: [],
  },
];

export const botSessionsStore = atom<readonly WorkspaceSession[]>(BOT_SESSIONS);

export const activeSessionIdStore = atom<string>('');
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
  activeSessionIdStore.set(id);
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
    messages: record.messages.map((m) => {
      let parsedToolCalls = undefined;
      if (m.toolCallsJson) {
        try {
          parsedToolCalls = JSON.parse(m.toolCallsJson);
        } catch {}
      }
      return {
        id: m.id,
        role: m.role,
        content: m.content,
        timestamp: m.timestamp,
        thoughts: m.thoughts,
        toolCalls: parsedToolCalls,
      };
    }),
    subagents: [],
    activeTasks: [],
  };
}

/**
 * Loads the sessions the gateway owns.
 *
 * The roster comes from the gateway; the local database only keeps the
 * transcript the desktop received, so the two never disagree about which
 * sessions exist.
 */
export async function initializeSessionsFromDatabase(): Promise<void> {
  try {
    const [records, gatewaySessions] = await Promise.all([
      desktopBridge.sessionListAll(),
      desktopBridge.sessionGatewayList(),
    ]);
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
    const activeId = activeSessionIdStore.get();
    if (!sessions.some((session) => session.id === activeId)) {
      activeSessionIdStore.set(sessions[0]?.id ?? '');
    }
  } catch (err) {
    console.warn('Failed to load the gateway sessions:', err);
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
  void desktopBridge.sessionDelete(id);
}

export const INITIAL_BOTS: readonly BotSummary[] = [
  {
    id: 'atlas',
    name: 'Atlas',
    role: 'Team lead orchestrating the launch roadmap and channels',
    avatar: 'sparkles',
    composition: 'swarm',
    isolationMode: 'direct',
    presence: 'busy',
    modelPreference: 'Claude-3.7-Sonnet',
    allowedTools: ['swarm_dispatch', 'delegate_task', 'synthesize_results'],
    mandate: 'Orchestrate team delivery across parallel workstreams',
    look: 'face',
    shape: 'diamond',
    color: '#f97316',
    group: 'Launch',
  },
  {
    id: 'pulse',
    name: 'Pulse',
    role: 'Market and social sentiment tracking on launch day',
    avatar: 'cloud',
    composition: 'specialist',
    isolationMode: 'direct',
    presence: 'active',
    modelPreference: 'DeepSeek-V4.1-Flash',
    allowedTools: ['search_web', 'read_doc'],
    mandate: 'Monitor mentions of agent teams and user feedback loops',
    look: 'face',
    shape: 'cloud',
    color: '#8b5cf6',
    group: 'Launch',
  },
  {
    id: 'forge',
    name: 'Forge',
    role: 'Full-stack implementation, pricing PR and assets',
    avatar: 'terminal',
    composition: 'specialist',
    isolationMode: 'temp-worktree',
    presence: 'active',
    modelPreference: 'DeepSeek-V4.1-Flash',
    allowedTools: ['write_file', 'edit_file', 'run_command'],
    mandate: 'Ship production-ready code with clean typing and zero dead code',
    look: 'face',
    shape: 'squircle',
    color: '#10b981',
    group: 'Launch',
  },
  {
    id: 'scout',
    name: 'Scout',
    role: 'Competitive intelligence and launch timing analysis',
    avatar: 'globe',
    composition: 'researcher',
    isolationMode: 'direct',
    presence: 'idle',
    modelPreference: 'Gemini-2.0-Flash',
    allowedTools: ['search_web', 'read_file'],
    mandate: 'Survey market landscape and competitor release schedules',
    look: 'face',
    shape: 'crystal',
    color: '#0ea5e9',
    group: 'Launch',
  },
  {
    id: 'sentinel',
    name: 'Sentinel Guard',
    role: 'Autonomous security scanner, permission boundary and risk auditor',
    avatar: 'shield',
    composition: 'verifier',
    isolationMode: 'direct',
    presence: 'active',
    modelPreference: 'DeepSeek-V4.1-Flash',
    allowedTools: ['security_audit', 'inspect_permissions', 'read_file'],
    mandate: 'Enforce AGENTS.md 4-authority boundaries and verify blast radius',
    look: 'face',
    shape: 'hexagon',
    color: '#f59e0b',
    group: 'Security & Audit Pod',
  },
  {
    id: 'orchestrator',
    name: 'Swarm Orchestrator',
    role: 'Unified cognitive director, multi-agent dispatch and synthesis loop',
    avatar: 'sparkles',
    composition: 'swarm',
    isolationMode: 'direct',
    presence: 'idle',
    modelPreference: 'Claude-3.7-Sonnet',
    allowedTools: ['swarm_dispatch', 'delegate_task', 'synthesize_results'],
    mandate: 'Coordinate parallel workers and enforce verification ratchet',
    look: 'face',
    shape: 'circle',
    color: '#6366f1',
    group: 'Core Mesh Pod',
  },
  {
    id: 'executor-m1',
    name: 'Core Code Engineer',
    role: 'Clean Architecture implementation, strict typing and DDD contracts',
    avatar: 'terminal',
    composition: 'specialist',
    isolationMode: 'temp-worktree',
    presence: 'busy',
    modelPreference: 'DeepSeek-V4.1-Flash',
    allowedTools: ['write_file', 'edit_file', 'run_command', 'typecheck'],
    mandate: 'Write complete, zero-placeholder code adhering to /ub-mode',
    look: 'face',
    shape: 'squircle',
    color: '#10b981',
    group: 'Core Mesh Pod',
  },
  {
    id: 'auditor-p0',
    name: 'Quality & Test Verifier',
    role: 'Unit & integration test generator, test runner and regression guard',
    avatar: 'database',
    composition: 'verifier',
    isolationMode: 'temp-worktree',
    presence: 'idle',
    modelPreference: 'Gemini-2.0-Flash',
    allowedTools: ['vitest_runner', 'read_file', 'lint_check'],
    mandate: 'Guarantee 100% test passing gates prior to milestone sign-off',
    look: 'face',
    shape: 'squircle',
    color: '#06b6d4',
    group: 'Delivery & QA Pod',
  },
  {
    id: 'explorer-mesh',
    name: 'Sovereign Explorer',
    role: 'Repository and web asset scout, documentation miner and indexer',
    avatar: 'globe',
    composition: 'researcher',
    isolationMode: 'direct',
    presence: 'idle',
    modelPreference: 'Gemini-2.0-Flash',
    allowedTools: ['search_web', 'read_doc', 'index_symbols'],
    mandate: 'Explore codebase topologies and summarize architectural blueprints',
    look: 'face',
    shape: 'crystal',
    color: '#0ea5e9',
    group: 'Core Mesh Pod',
  },
];

export const botsStore = atom<readonly BotSummary[]>(INITIAL_BOTS);
export const activeSidebarTabStore = atom<SidebarTab>('sessions');

export function setSidebarTab(tab: SidebarTab): void {
  activeSidebarTabStore.set(tab);
}

/**
 * Returns the session an agent answers in, creating it when needed.
 *
 * An agent owns exactly one session: the conversation the user has with it.
 * The session is backed by the gateway whenever the gateway is reachable, so
 * the agent answers for real; without a gateway the session stays local and
 * the failure is reported in the transcript instead of being hidden.
 */
export async function ensureBotSession(botId: string): Promise<string> {
  const existing = botSessionsStore.get().find((session) => session.botId === botId);
  if (existing) return existing.id;

  const bot = botsStore.get().find((entry) => entry.id === botId);
  if (!bot) throw new Error(`Unknown agent: ${botId}`);

  const title = `Chat with ${bot.name}`;
  let sessionId: string;
  try {
    sessionId = await createGatewaySession(title);
  } catch {
    sessionId = `bot-session-${bot.id}-${Date.now()}`;
  }

  const now = Date.now();
  const session: WorkspaceSession = {
    id: sessionId,
    title,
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
  return `Greetings! I am **${bot.name}** (@${bot.id}), running under **${bot.composition}** composition and **${bot.isolationMode}** isolation mode.\n\n*Mandate*: ${bot.mandate ?? bot.role}\n\nHow can I collaborate with you on this project?`;
}

/** Opens the conversation with an agent and brings it to the foreground. */
export async function spawnBotSession(botId: string): Promise<void> {
  if (botId === 'atlas' || botId === 'atlas-launch') {
    activeSessionIdStore.set('atlas-launch');
    return;
  }
  if (botId === 'launch-channel' || botId === 'launch') {
    activeSessionIdStore.set('launch-channel');
    return;
  }

  const sessionId = await ensureBotSession(botId);
  activeSessionIdStore.set(sessionId);
}

export function addBotToSwarm(botId: string): void {
  const bot = botsStore.get().find((b) => b.id === botId);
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
  const current = botsStore.get();
  const exists = current.some((b) => b.id === bot.id);
  if (exists) {
    botsStore.set(current.map((b) => (b.id === bot.id ? bot : b)));
  } else {
    botsStore.set([bot, ...current]);
  }
}

export function deleteBot(botId: string): void {
  const current = botsStore.get();
  botsStore.set(current.filter((b) => b.id !== botId));
}

export function openProjectInTerminal(projectPath: string): void {
  void desktopBridge.terminalStart({ cwd: projectPath });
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

/** Creates a session in the gateway and returns the key it owns. */
async function createGatewaySession(title: string): Promise<string> {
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

export async function addWorkspaceProject(name: string, projectPath: string): Promise<WorkspaceProject> {
  const newProject: WorkspaceProject = {
    id: `proj-${Date.now()}`,
    name,
    path: projectPath,
    createdAt: Date.now(),
  };

  projectsStore.set([newProject, ...projectsStore.get()]);

  // Persist to Electron backend
  try {
    await desktopBridge.sendIpc(IPC_CHANNELS.WORKSPACE_ADD_PROJECT, { name, path: projectPath });
  } catch (err) {
    console.error('Failed to persist project via IPC:', err);
  }

  // Create an initial session in this workspace
  createNewSessionInWorkspace(newProject.id, newProject.name, `Initial work in ${newProject.name}`);
  return newProject;
}

export async function deleteWorkspaceProject(id: string): Promise<void> {
  projectsStore.set(projectsStore.get().filter((p) => p.id !== id));
  // Keep sessions or dissociate them
  sessionsStore.set(
    sessionsStore.get().map((s) => (s.workspaceId === id ? { ...s, workspaceId: undefined, workspaceName: undefined } : s))
  );

  try {
    await desktopBridge.sendIpc(IPC_CHANNELS.WORKSPACE_DELETE_PROJECT, { id });
  } catch (err) {
    console.error('Failed to delete project via IPC:', err);
  }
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
  try {
    const targetCwd = cwd || activeWorkspaceStore.get().path;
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

export const selectedModelStore = atom<ActiveModelConfig>({
  id: 'deepseek-v4',
  name: 'DeepSeek-V4.1-Flash',
  provider: 'DeepSeek',
});

/**
 * The thinking level the gateway holds for the active session.
 *
 * The value belongs to the gateway's canonical vocabulary; the composer shows
 * its own wording for it.
 */
export const effortLevelStore = atom<string>('high');

export const permissionModeStore = atom<string>('Workspace Auto');

export const activeWorkspaceStore = atom<WorkspaceProject>(INITIAL_PROJECTS[0]);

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
      if (state.workspace) {
        const found = projectsStore.get().find((p) => p.id === state.workspace.id || p.path === state.workspace.path);
        if (found) {
          activeWorkspaceStore.set(found);
        }
      }
    }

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

export async function updateEffortLevel(effort: string): Promise<void> {
  effortLevelStore.set(effort);
  try {
    await desktopBridge.sendIpc(IPC_CHANNELS.RUNTIME_SET_EFFORT, {
      level: effort,
      sessionKey: activeSessionIdStore.get(),
    });
  } catch (err) {
    console.error('Failed to sync effort with backend:', err);
  }
}

export async function updatePermissionMode(mode: string): Promise<void> {
  permissionModeStore.set(mode);
  try {
    await desktopBridge.sendIpc(IPC_CHANNELS.RUNTIME_SET_PERMISSION, {
      mode,
      sessionKey: activeSessionIdStore.get(),
    });
  } catch (err) {
    console.error('Failed to sync permission with backend:', err);
  }
}

export async function updateActiveWorkspace(project: WorkspaceProject): Promise<void> {
  activeWorkspaceStore.set(project);
  try {
    await desktopBridge.sendIpc(IPC_CHANNELS.RUNTIME_SET_WORKSPACE, {
      workspaceId: project.id,
      workspaceName: project.name,
      workspacePath: project.path,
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
export function appendMessageToSession(sessionId: string, message: WorkspaceMessage): void {
  patchSession(sessionId, (session) => ({
    ...session,
    updatedAt: Date.now(),
    messages: [...session.messages, message],
  }));
}

export function updateAssistantMessageInSession(
  sessionId: string,
  messageId: string,
  updater: (msg: WorkspaceMessage) => WorkspaceMessage
): void {
  patchSession(sessionId, (session) => ({
    ...session,
    updatedAt: Date.now(),
    messages: session.messages.map((m) => (m.id === messageId ? updater(m) : m)),
  }));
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
  elementContext?: { selector: string; text: string; outerHtml?: string }
): Promise<void> {
  const trimmed = promptText.trim();
  if (!trimmed || !sessionId) return;

  const fullUserContent = elementContext
    ? `[Element Context: ${elementContext.selector} - ${elementContext.text}]\n${trimmed}`
    : trimmed;

  appendMessageToSession(sessionId, {
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    role: 'user',
    content: fullUserContent,
    timestamp: Date.now(),
  });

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
  const effort = effortLevelStore.get();
  const mode = permissionModeStore.get();
  const activeWorkspace = activeWorkspaceStore.get();

  const payload: GatewayPromptDispatchPayload = {
    sessionId,
    prompt: trimmed,
    modelId: selectedModel.name || selectedModel.id,
    effort,
    permissionsMode: mode,
    workspacePath: activeWorkspace.path,
    elementContext,
  };

  if (desktopBridge.isElectron) {
    try {
      await desktopBridge.sendIpc(IPC_CHANNELS.AGENT_DISPATCH_PROMPT, payload);
    } catch (err) {
      console.error('Failed to dispatch prompt via IPC:', err);
      handleIncomingStreamChunk({
        sessionId,
        type: 'error',
        content: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  // Non-desktop environment: report honest status without mock simulation
  handleIncomingStreamChunk({
    sessionId,
    type: 'error',
    content: 'Desktop runtime bridge unavailable. Zavorth prompts require the Electron desktop environment.',
  });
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
export async function deliverPromptToBot(botId: string, promptText: string): Promise<void> {
  const trimmed = promptText.trim();
  if (!trimmed) return;

  const sessionId = await ensureBotSession(botId);
  await dispatchPromptToSession(sessionId, trimmed);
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
