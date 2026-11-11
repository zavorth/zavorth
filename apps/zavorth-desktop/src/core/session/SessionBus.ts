import { atom } from 'nanostores';
import { type BotSummary, type SidebarTab, ORB_PALETTES } from '@zavorth/ui';
import type { WorkspaceSession, WorkspaceMessage, SubagentSession, WorkspaceProject, ToolCallExecution } from './types.js';
import { desktopBridge } from '../bridge/DesktopBridge.js';
import {
  IPC_CHANNELS,
  type ProjectRecord,
  type OpenDirectoryResult,
  type RuntimeStateSnapshotPayload,
  type AgentExecutionStreamChunk,
  type GatewayPromptDispatchPayload,
  type SavedSessionRecord,
  type SavedMessageRecord,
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

export const sessionsStore = atom<readonly WorkspaceSession[]>([
  // =========================================================================
  // 1. PINNED CONVERSATIONS
  // =========================================================================
  {
    id: 'pinned-logo',
    title: 'Programe.ai Logo Identity',
    isPinned: true,
    createdAt: Date.now() - 14400000,
    updatedAt: Date.now() - 7200000,
    messages: [
      {
        id: 'msg-logo-1',
        role: 'user',
        content: 'Review the vector logos in brand assets and suggest SVG optimization for dark theme.',
        timestamp: Date.now() - 14400000,
      },
      {
        id: 'msg-logo-2',
        role: 'assistant',
        content: 'Optimized 4 SVG variants: reduced stroke weights to 1.2px, embedded pure CSS custom properties for dark mode `#ededef`, and exported lossless minified paths.',
        timestamp: Date.now() - 14300000,
      },
    ],
    subagents: [],
    activeTasks: [],
  },
  {
    id: 'pinned-brain',
    title: 'Brain Architecture',
    isPinned: true,
    createdAt: Date.now() - 10800000,
    updatedAt: Date.now() - 3600000,
    messages: [
      {
        id: 'msg-brain-1',
        role: 'user',
        content: 'Audit session bus memory isolation and verify IPC message boundaries.',
        timestamp: Date.now() - 10800000,
      },
      {
        id: 'msg-brain-2',
        role: 'assistant',
        content: 'Verified NanoStores reactive atom tree. Zero memory leaks across active sessions, atomic IPC communication with electron main process.',
        timestamp: Date.now() - 10700000,
      },
    ],
    subagents: [],
    activeTasks: [],
  },
  {
    id: 'pinned-yt',
    title: 'YouTube Manager Agent',
    isPinned: true,
    createdAt: Date.now() - 86400000,
    updatedAt: Date.now() - 43200000,
    messages: [
      {
        id: 'msg-yt-1',
        role: 'user',
        content: 'Check latest channel metrics and generate draft descriptions for video publishing.',
        timestamp: Date.now() - 86400000,
      },
      {
        id: 'msg-yt-2',
        role: 'assistant',
        content: 'Draft descriptions generated with timestamps and SEO tags. Video publishing queue is ready for review.',
        timestamp: Date.now() - 86300000,
      },
    ],
    subagents: [],
    activeTasks: [],
  },

  // =========================================================================
  // 2. WORKSPACE: DEV WORKSPACE (Exact sessions from user screenshot)
  // =========================================================================
  {
    id: 'dev-ontol',
    title: 'Zavorth Cockpit Ontology...',
    isPinned: false,
    workspaceId: 'dev-workspace',
    workspaceName: 'DEV WORKSPACE',
    statusIndicator: 'none',
    createdAt: Date.now() - 25000000,
    updatedAt: Date.now() - 12000000,
    messages: [
      {
        id: 'msg-ontol-1',
        role: 'user',
        content: 'Audit domain model entities and IPC contracts between Cockpit and Desktop.',
        timestamp: Date.now() - 25000000,
      },
      {
        id: 'msg-ontol-2',
        role: 'assistant',
        content: 'Domain models audited: session-permission-exec-mode, project-registry, and token-meter aligned with clean architecture.',
        timestamp: Date.now() - 24900000,
      },
    ],
    subagents: [],
    activeTasks: [],
  },
  {
    id: 'dev-falta',
    title: 'FALTA FAZER',
    isPinned: false,
    workspaceId: 'dev-workspace',
    workspaceName: 'DEV WORKSPACE',
    statusIndicator: 'blue',
    createdAt: Date.now() - 21000000,
    updatedAt: Date.now() - 200000,
    messages: [
      {
        id: 'msg-falta-1',
        role: 'user',
        content: 'List remaining desktop parity items: project explorer integration, context menus, and display options.',
        timestamp: Date.now() - 21000000,
      },
      {
        id: 'msg-falta-2',
        role: 'assistant',
        content: 'Active item: connecting sidebar project hover actions (`⋮` and `+`), file explorer shell integration, and sort/filter display options.',
        timestamp: Date.now() - 20900000,
        thoughts: 'Evaluating remaining desktop parity items against Wave 1 specifications and unified surfaces contract: full-width user bubble, calm approval card, and tokenomics telemetry.',
        thinkingDurationMs: 1240,
        tokenomics: {
          promptTokens: 1840,
          reasoningTokens: 420,
          completionTokens: 210,
          cacheReadTokens: 1024,
          costCents: 0.18,
          modelName: 'DeepSeek-V4.1-Flash',
          durationMs: 1240,
        },
        approvalRequest: {
          id: 'appr-wave1-1',
          toolName: 'workspace_apply_patch',
          title: 'Apply Wave 1 Chat & Composer Surface Unification',
          commandOrDetails: 'git apply patch-wave1-chat-composer.diff --check\nUpdating ChatStreamView with ActionApprovalCard and EffortPanel',
          diff: '@@ -14,6 +14,9 @@\n+import { ActionApprovalCard, EffortPanel } from "@zavorth/ui";\n+import { TurnTokenomicsBadge } from "@zavorth/ui";',
          riskLevel: 'medium',
          blastRadius: 'Replaces legacy user bubble and embeds calm approval cards in apps/zavorth-desktop',
          status: 'pending',
        },
      },
    ],
    subagents: [],
    activeTasks: [],
  },
  {
    id: 'dev-orchestration',
    title: 'Agent Orchestration Review...',
    isPinned: false,
    workspaceId: 'dev-workspace',
    workspaceName: 'DEV WORKSPACE',
    statusIndicator: 'none',
    createdAt: Date.now() - 18000000,
    updatedAt: Date.now() - 9000000,
    messages: [
      {
        id: 'msg-orch-1',
        role: 'user',
        content: 'Compare recursive agent dispatch against the orchestration plane and its supervision model.',
        timestamp: Date.now() - 18000000,
      },
      {
        id: 'msg-orch-2',
        role: 'assistant',
        content: 'Zavorth SwarmScalePlane provides budget containment and supervisor validation absent in generic loops.',
        timestamp: Date.now() - 17900000,
      },
    ],
    subagents: [],
    activeTasks: [],
  },
  {
    id: 'dev-transact',
    title: 'Arquitetura do Transaction...',
    isPinned: false,
    workspaceId: 'dev-workspace',
    workspaceName: 'DEV WORKSPACE',
    statusIndicator: 'none',
    createdAt: Date.now() - 15000000,
    updatedAt: Date.now() - 7500000,
    messages: [
      {
        id: 'msg-trans-1',
        role: 'user',
        content: 'Review transactional rollback boundaries for workspace file modifications.',
        timestamp: Date.now() - 15000000,
      },
      {
        id: 'msg-trans-2',
        role: 'assistant',
        content: 'ShadowCheckpointStore verified: atomic snapshots recorded before write operations with one-click restore.',
        timestamp: Date.now() - 14900000,
      },
    ],
    subagents: [],
    activeTasks: [],
  },

  // =========================================================================
  // 3. WORKSPACE: QuantBrasil Redesign
  // =========================================================================
  {
    id: 'eng-387',
    title: 'ENG-387/388 Renewal pric...',
    isPinned: false,
    workspaceId: 'quantbrasil',
    workspaceName: 'QuantBrasil Redesign',
    statusIndicator: 'blue',
    createdAt: Date.now() - 18000000,
    updatedAt: Date.now() - 9000000,
    messages: [
      {
        id: 'msg-387-1',
        role: 'user',
        content: 'Update the pricing card renewal logic for enterprise subscribers.',
        timestamp: Date.now() - 18000000,
      },
      {
        id: 'msg-387-2',
        role: 'assistant',
        content: 'Adjusted discount tiers and localized Brazilian Real currency formatting (R$). Verified checkout redirects.',
        timestamp: Date.now() - 17900000,
      },
    ],
    subagents: [],
    activeTasks: [],
  },
  {
    id: 'eng-342',
    title: 'ENG-342 Meta Pixel and priv...',
    isPinned: false,
    workspaceId: 'quantbrasil',
    workspaceName: 'QuantBrasil Redesign',
    statusIndicator: 'blue',
    createdAt: Date.now() - 14400000,
    updatedAt: Date.now() - 7200000,
    messages: [
      {
        id: 'msg-342-1',
        role: 'user',
        content: 'Implement privacy sandbox compliance and defer Meta Pixel initialization.',
        timestamp: Date.now() - 14400000,
      },
      {
        id: 'msg-342-2',
        role: 'assistant',
        content: 'Pixel is now deferred until user consent is granted via the GDPR/LGPD banner. Zero unconsented telemetry tracking.',
        timestamp: Date.now() - 14300000,
      },
    ],
    subagents: [],
    activeTasks: [],
  },
  {
    id: 'eng-backend',
    title: 'Upgrade the backend web st...',
    isPinned: false,
    workspaceId: 'quantbrasil',
    workspaceName: 'QuantBrasil Redesign',
    statusIndicator: 'none',
    createdAt: Date.now() - 10800000,
    updatedAt: Date.now() - 5400000,
    messages: [
      {
        id: 'msg-back-1',
        role: 'user',
        content: 'Migrate Node.js microservices to Fastify v5 with strict TypeScript contracts.',
        timestamp: Date.now() - 10800000,
      },
      {
        id: 'msg-back-2',
        role: 'assistant',
        content: 'Completed Fastify schema migration. Benchmark indicates a 32% latency reduction on the quote feed API.',
        timestamp: Date.now() - 10700000,
      },
    ],
    subagents: [],
    activeTasks: [],
  },
  {
    id: 'eng-399',
    title: 'ENG-399/413 Sign-up and o...',
    isPinned: false,
    workspaceId: 'quantbrasil',
    workspaceName: 'QuantBrasil Redesign',
    statusIndicator: 'blue',
    createdAt: Date.now() - 7200000,
    updatedAt: Date.now() - 3600000,
    messages: [
      {
        id: 'msg-399-1',
        role: 'user',
        content: 'Redesign onboarding step 2 with passwordless SMS and email OTP confirmation.',
        timestamp: Date.now() - 7200000,
      },
      {
        id: 'msg-399-2',
        role: 'assistant',
        content: 'Step 2 updated with automatic focus progression and 6-digit PIN input. Clean keyboard navigation verified.',
        timestamp: Date.now() - 7100000,
      },
    ],
    subagents: [],
    activeTasks: [],
  },
  {
    id: 'eng-412',
    title: 'ENG-412 App redesign',
    isPinned: false,
    workspaceId: 'quantbrasil',
    workspaceName: 'QuantBrasil Redesign',
    statusIndicator: 'blue',
    createdAt: Date.now() - 5400000,
    updatedAt: Date.now() - 2700000,
    messages: [
      {
        id: 'msg-412-1',
        role: 'user',
        content: 'Align the navigation rail and mobile drawer with the sovereign token scale.',
        timestamp: Date.now() - 5400000,
      },
      {
        id: 'msg-412-2',
        role: 'assistant',
        content: 'Drawer and rail updated with `#161519` background, `#23222a` borders, and responsive breakpoint transitions.',
        timestamp: Date.now() - 5300000,
      },
    ],
    subagents: [],
    activeTasks: [],
  },
  {
    id: 'eng-400',
    title: 'ENG-400 Credits',
    isPinned: false,
    workspaceId: 'quantbrasil',
    workspaceName: 'QuantBrasil Redesign',
    statusIndicator: 'amber',
    createdAt: Date.now() - 3600000,
    updatedAt: Date.now(),
    messages: [
      {
        id: 'msg-1',
        role: 'user',
        content: 'Which image models do I have available in higgsfield?',
        timestamp: Date.now() - 3600000,
      },
      {
        id: 'msg-2',
        role: 'assistant',
        content: 'Loaded tools, used Higgsfield >\n\nYour Higgsfield account has these image models, grouped by use:',
        timestamp: Date.now() - 3500000,
        thoughts: 'Evaluating Higgsfield MCP registry tools, resolving local connector permissions, and formatting models catalog by workload categories...',
      },
      {
        id: 'msg-3',
        role: 'user',
        content: 'Please make a gif of a duck trying fly',
        timestamp: Date.now() - 600000,
      },
    ],
    subagents: [
      {
        id: 'sub-1',
        parentSessionId: 'eng-400',
        name: 'Worktree Code Generator',
        role: 'Cleanroom Refactorer',
        branchName: 'feat/cleanroom-core',
        worktreePath: 'worktrees/wt-core',
        status: 'running',
        unreadCount: 0,
      },
    ],
    activeTasks: [
      {
        id: 'task-1',
        title: 'DevPreview Localhost Probe',
        type: 'watch',
        startedAt: Date.now() - 1200000,
        status: 'running',
      },
    ],
  },
  {
    id: 'eng-411',
    title: 'ENG-411/414 Public site and...',
    isPinned: false,
    workspaceId: 'quantbrasil',
    workspaceName: 'QuantBrasil Redesign',
    statusIndicator: 'blue',
    createdAt: Date.now() - 1800000,
    updatedAt: Date.now() - 900000,
    messages: [
      {
        id: 'msg-411-1',
        role: 'user',
        content: 'Check SEO open-graph tags and social cards for the public landing page.',
        timestamp: Date.now() - 1800000,
      },
      {
        id: 'msg-411-2',
        role: 'assistant',
        content: 'Meta tags verified: twitter:card, og:image (1200x630), and title tags generated dynamically per route.',
        timestamp: Date.now() - 1700000,
      },
    ],
    subagents: [],
    activeTasks: [],
  },

  // =========================================================================
  // 4. DIRECT SESSIONS (Ad-hoc / Sem Workspace)
  // =========================================================================
  {
    id: 'direct-models',
    title: 'Available image models',
    isPinned: false,
    createdAt: Date.now() - 7200000,
    updatedAt: Date.now() - 1800000,
    messages: [
      {
        id: 'msg-dir-1',
        role: 'user',
        content: 'Explore video and image generation models with motion control support.',
        timestamp: Date.now() - 7200000,
      },
      {
        id: 'msg-dir-2',
        role: 'assistant',
        content: 'Catalogued Kling O1, Seedream 5.0 Pro and FLUX.2 with multi-reference and directional camera support.',
        timestamp: Date.now() - 7100000,
      },
    ],
    subagents: [],
    activeTasks: [],
  },
  {
    id: 'direct-benchmark',
    title: 'Subagent Worktree Benchmark',
    isPinned: false,
    createdAt: Date.now() - 14400000,
    updatedAt: Date.now() - 7200000,
    messages: [
      {
        id: 'msg-bench-1',
        role: 'user',
        content: 'Benchmark isolated worktree branch creation performance against git clone.',
        timestamp: Date.now() - 14400000,
      },
      {
        id: 'msg-bench-2',
        role: 'assistant',
        content: 'Worktree generation completed in 42ms with shared object store, zero duplicate node_modules overhead.',
        timestamp: Date.now() - 14300000,
      },
    ],
    subagents: [],
    activeTasks: [],
  },
  {
    id: 'direct-mnemos',
    title: 'MNEMOS Research Notebook Synthesis',
    isPinned: false,
    createdAt: Date.now() - 28800000,
    updatedAt: Date.now() - 14400000,
    messages: [
      {
        id: 'msg-research-1',
        role: 'user',
        content: 'Draft the technical specification for MNEMOS research graph persistence.',
        timestamp: Date.now() - 28800000,
      },
      {
        id: 'msg-research-2',
        role: 'assistant',
        content: 'Outline synthesized: SQLite vector embeddings + Markdown frontmatter index + localized semantic clustering.',
        timestamp: Date.now() - 28700000,
      },
    ],
    subagents: [],
    activeTasks: [],
  },
]);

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

export const activeSessionIdStore = atom<string>('dev-falta');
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

function mapSessionToRecord(session: WorkspaceSession): SavedSessionRecord {
  return {
    id: session.id,
    projectId: session.workspaceId,
    title: session.title,
    isPinned: session.isPinned,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    messages: session.messages.map((m) => ({
      id: m.id,
      sessionId: session.id,
      role: m.role,
      content: m.content,
      timestamp: m.timestamp,
      thoughts: m.thoughts,
      toolCallsJson: m.toolCalls ? JSON.stringify(m.toolCalls) : undefined,
    })),
  };
}

export async function persistSessionToDatabase(session: WorkspaceSession): Promise<void> {
  try {
    const record = mapSessionToRecord(session);
    await desktopBridge.sessionSave(record);
  } catch {}
}

export async function initializeSessionsFromDatabase(): Promise<void> {
  try {
    const records = await desktopBridge.sessionListAll();
    if (records && records.length > 0) {
      const mapped = records.map(mapRecordToSession);
      sessionsStore.set(mapped);
      const activeId = activeSessionIdStore.get();
      if (!mapped.some((s) => s.id === activeId)) {
        activeSessionIdStore.set(mapped[0].id);
      }
    }
  } catch {}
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
    void persistSessionToDatabase(updatedSession);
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

export function spawnBotSession(botId: string): void {
  if (botId === 'atlas' || botId === 'atlas-launch') {
    activeSessionIdStore.set('atlas-launch');
    return;
  }
  if (botId === 'launch-channel' || botId === 'launch') {
    activeSessionIdStore.set('launch-channel');
    return;
  }

  const bot = botsStore.get().find((b) => b.id === botId);
  const title = bot ? `Chat with ${bot.name}` : `Bot Session: ${botId}`;
  const newSession: WorkspaceSession = {
    id: `bot-session-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    isPinned: false,
    workspaceId: 'bots',
    workspaceName: bot?.name,
    statusIndicator: 'blue',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [
      {
        id: `bot-intro-${Date.now()}`,
        role: 'assistant',
        content: bot
          ? `Greetings! I am **${bot.name}** (@${bot.id}), running under **${bot.composition}** composition and **${bot.isolationMode}** isolation mode.\n\n*Mandate*: ${bot.mandate ?? bot.role}\n\nHow can I collaborate with you on this project?`
          : `Session initiated with agent @${botId}.`,
        timestamp: Date.now(),
      },
    ],
    subagents: [],
    activeTasks: [],
  };

  // Bot sessions are stored in the isolated botSessionsStore — never in sessionsStore
  botSessionsStore.set([newSession, ...botSessionsStore.get()]);
  activeSessionIdStore.set(newSession.id);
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
    void persistSessionToDatabase(updatedSession);
  }
}

export function addMessageToActiveSession(message: WorkspaceMessage): void {
  const activeId = activeSessionIdStore.get();
  const current = sessionsStore.get();
  let updatedSession: WorkspaceSession | null = null;
  sessionsStore.set(
    current.map((session) => {
      if (session.id !== activeId) return session;
      updatedSession = {
        ...session,
        updatedAt: Date.now(),
        messages: [...session.messages, message],
      };
      return updatedSession;
    })
  );
  if (updatedSession) {
    void persistSessionToDatabase(updatedSession);
  }
}

export function createNewSession(title = 'New Session'): string {
  const id = `session-${Date.now()}`;
  const newSession: WorkspaceSession = {
    id,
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
  activeSessionIdStore.set(id);
  void persistSessionToDatabase(newSession);
  return id;
}

export function createNewSessionInWorkspace(workspaceId: string, workspaceName: string, title?: string): string {
  const id = `session-${Date.now()}`;
  const newSession: WorkspaceSession = {
    id,
    title: title || `Task in ${workspaceName}`,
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
  activeSessionIdStore.set(id);
  void persistSessionToDatabase(newSession);
  return id;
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

export async function promptOpenProjectFolder(): Promise<WorkspaceProject | null> {
  try {
    const result = await desktopBridge.sendIpc<OpenDirectoryResult>(IPC_CHANNELS.WORKSPACE_OPEN_DIALOG);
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
// Synchronized with data/runtime/zavorth-runtime-state-bus.json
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

export const isStreamingStore = atom<boolean>(false);
export const activeStreamingSessionIdStore = atom<string | null>(null);
export const activeThinkingStore = atom<string>('');
export const activeStreamingToolCallsStore = atom<readonly ToolCallExecution[]>([]);
export const currentTurnTokensStore = atom<number>(0);

let currentAssistantMessageId: string | null = null;
let streamAbortController: AbortController | null = null;

export function updateAssistantMessageInSession(
  sessionId: string,
  messageId: string,
  updater: (msg: WorkspaceMessage) => WorkspaceMessage
): void {
  const current = sessionsStore.get();
  sessionsStore.set(
    current.map((session) => {
      if (session.id !== sessionId) return session;
      return {
        ...session,
        updatedAt: Date.now(),
        messages: session.messages.map((m) => (m.id === messageId ? updater(m) : m)),
      };
    })
  );
}

function handleIncomingStreamChunk(chunk: AgentExecutionStreamChunk): void {
  const sessionId = chunk.sessionId;
  if (!currentAssistantMessageId) return;

  switch (chunk.type) {
    case 'thought-delta': {
      const newThoughts = (activeThinkingStore.get() + chunk.content).trimStart();
      activeThinkingStore.set(newThoughts);
      updateAssistantMessageInSession(sessionId, currentAssistantMessageId, (msg) => ({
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
      activeStreamingToolCallsStore.set(updatedTools);
      updateAssistantMessageInSession(sessionId, currentAssistantMessageId, (msg) => ({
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
      activeStreamingToolCallsStore.set(updatedTools);
      updateAssistantMessageInSession(sessionId, currentAssistantMessageId, (msg) => ({
        ...msg,
        toolCalls: updatedTools,
      }));
      break;
    }

    case 'text-delta': {
      updateAssistantMessageInSession(sessionId, currentAssistantMessageId, (msg) => ({
        ...msg,
        content: msg.content + chunk.content,
      }));
      currentTurnTokensStore.set(currentTurnTokensStore.get() + 1);
      break;
    }

    case 'finish': {
      isStreamingStore.set(false);
      activeStreamingSessionIdStore.set(null);
      currentAssistantMessageId = null;
      const finishedSession = sessionsStore.get().find((s) => s.id === sessionId);
      if (finishedSession) {
        void persistSessionToDatabase(finishedSession);
      }
      break;
    }

    case 'error': {
      updateAssistantMessageInSession(sessionId, currentAssistantMessageId, (msg) => ({
        ...msg,
        content: msg.content ? `${msg.content}\n\n[Error: ${chunk.content}]` : `[Error: ${chunk.content}]`,
      }));
      isStreamingStore.set(false);
      activeStreamingSessionIdStore.set(null);
      currentAssistantMessageId = null;
      const erroredSession = sessionsStore.get().find((s) => s.id === sessionId);
      if (erroredSession) {
        void persistSessionToDatabase(erroredSession);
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

export async function dispatchPromptToAgent(
  promptText: string,
  elementContext?: { selector: string; text: string; outerHtml?: string }
): Promise<void> {
  const activeId = activeSessionIdStore.get();
  if (!activeId) return;

  const trimmed = promptText.trim();
  if (!trimmed) return;

  const fullUserContent = elementContext
    ? `[Element Context: ${elementContext.selector} - ${elementContext.text}]\n${trimmed}`
    : trimmed;

  // 1. Append User Message
  addMessageToActiveSession({
    id: `msg-${Date.now()}`,
    role: 'user',
    content: fullUserContent,
    timestamp: Date.now(),
  });

  // 2. Prepare Assistant Message Placeholder
  const assistantId = `msg-asst-${Date.now() + 1}`;
  currentAssistantMessageId = assistantId;
  isStreamingStore.set(true);
  activeStreamingSessionIdStore.set(activeId);
  activeThinkingStore.set('');
  activeStreamingToolCallsStore.set([]);
  currentTurnTokensStore.set(0);

  addMessageToActiveSession({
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
    sessionId: activeId,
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
        sessionId: activeId,
        type: 'error',
        content: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  // Non-desktop environment: report honest status without mock simulation
  handleIncomingStreamChunk({
    sessionId: activeId,
    type: 'error',
    content: 'Desktop runtime bridge unavailable. Zavorth prompts require the Electron desktop environment.',
  });
}

export function cancelActiveStream(): void {
  const activeSessionId = activeStreamingSessionIdStore.get() || activeSessionIdStore.get();
  if (streamAbortController) {
    streamAbortController.abort();
    streamAbortController = null;
  }

  isStreamingStore.set(false);
  activeStreamingSessionIdStore.set(null);

  if (currentAssistantMessageId && activeSessionId) {
    updateAssistantMessageInSession(activeSessionId, currentAssistantMessageId, (msg) => ({
      ...msg,
      content: msg.content ? `${msg.content} [Turn cancelled by user]` : '[Turn cancelled by user]',
    }));
  }
  currentAssistantMessageId = null;

  if (desktopBridge.isElectron && activeSessionId) {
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
