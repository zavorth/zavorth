// App and Island state store for Zavorth Dynamic Island.
// Precision ported and adapted to Zavorth Native domain models.

import type { BotEmoteName, BotStateName, IslandMode, IslandViewName } from './layout';

export type AgentSource = 'zavorth' | 'subagent' | 'session';
export type PillBadge = 'approval' | 'finished' | 'error';

export interface AgentTask {
  id: string;
  name: string;
  color: string;
  state: BotStateName;
  stepIndex: number;
  steps: string[];
  source: AgentSource;
  isIntegration: boolean;
  emote?: BotEmoteName | null;
  pillBadge?: PillBadge | null;
  sessionCwd?: string | null;
}

export interface ApprovalInfo {
  requestId: string;
  sessionId: string;
  tool: string;
  command: string;
  description?: string;
  serverRequestId?: string;
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
}

export type PromptContext =
  | { kind: 'window'; appName: string; title: string; url?: string }
  | { kind: 'file'; name: string; path?: string };

export interface ResultItem {
  label: string;
  detail: string;
  url?: string;
}

export interface SearchResult {
  title: string;
  items: ResultItem[];
  note?: string;
}

const createTask = (
  id: string,
  name: string,
  color: string,
  source: AgentSource,
): AgentTask => ({
  id,
  name,
  color,
  state: 'idle',
  stepIndex: 0,
  steps: [],
  source,
  isIntegration: true,
});

export const DEFAULT_ZAVORTH_TASKS: AgentTask[] = [
  createTask('session_main', 'Zavorth Core', '#10B981', 'zavorth'),
  createTask('subagent_research', 'Researcher', '#A78BFA', 'subagent'),
  createTask('subagent_exec', 'Executor', '#34D399', 'subagent'),
  createTask('subagent_logic', 'Architect', '#60A5FA', 'subagent'),
  createTask('subagent_synth', 'Synthesizer', '#F472B6', 'subagent'),
];

export interface IntegrationInfo {
  data: Record<string, unknown>;
  error: string | null;
  loaded: boolean;
  configured: boolean;
}

export interface Settings {
  soundEnabled: boolean;
  soundVolume: number;
  autoCloseInterval: number;
  absenceInterval: number;
  activeIntegrations: string[];
  screen: 'primary' | 'cursor';
  autostart: boolean;
  model: string;
}

export const DEFAULT_SETTINGS: Settings = {
  soundEnabled: true,
  soundVolume: 0.12,
  autoCloseInterval: 15,
  absenceInterval: 180,
  activeIntegrations: ['subagent_research', 'subagent_exec'],
  screen: 'primary',
  autostart: false,
  model: 'zavorth-ultra-2',
};

type Listener = () => void;

class AppState {
  mode: IslandMode = 'hidden';
  view: IslandViewName = 'overview';

  tasks: AgentTask[] = [];
  focusId: string | null = null;

  stateOverride: BotStateName | null = null;

  mouse = { x: 0, y: 0 };
  mouseInIsland = { x: 0, y: 0 };

  isPinned = false;
  paused = false;

  uploadProgress = 0;
  uploadDuration = 2.4;
  fileDragOver = false;

  promptContext: PromptContext | null = null;
  droppedFile: { name: string; path: string } | null = null;
  noteMessage: string | null = null;
  searchResult: SearchResult | null = null;
  chatHistory: ChatMessage[] = [];
  pendingApproval: ApprovalInfo | null = null;

  integrations: Record<string, IntegrationInfo> = {};

  lastActivity = performance.now();
  settings: Settings = { ...DEFAULT_SETTINGS };

  private listeners = new Set<Listener>();

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify(): void {
    for (const fn of this.listeners) fn();
  }

  get focusTask(): AgentTask | null {
    return this.tasks.find((t) => t.id === this.focusId) ?? this.tasks[0] ?? null;
  }

  get effectiveState(): BotStateName {
    return this.stateOverride ?? this.focusTask?.state ?? 'idle';
  }

  get otherTasks(): AgentTask[] {
    return this.tasks.filter((t) => t.id !== this.focusId);
  }

  setFocus(id: string): void {
    const t = this.tasks.find((x) => x.id === id);
    if (!t) return;
    this.focusId = id;
    t.pillBadge = null;
    this.notify();
  }

  updateTask(id: string, state: BotStateName): void {
    const t = this.tasks.find((x) => x.id === id);
    if (!t) return;
    t.state = state;
    this.notify();
  }

  appendStep(id: string, step: string): void {
    const t = this.tasks.find((x) => x.id === id);
    if (!t) return;
    t.steps.push(step);
    if (t.steps.length > 20) t.steps.shift();
    t.stepIndex = t.steps.length - 1;
    this.notify();
  }

  setPillBadge(id: string, badge: PillBadge | null): void {
    const t = this.tasks.find((x) => x.id === id);
    if (!t) return;
    t.pillBadge = badge;
    this.notify();
  }

  loadTasks(): void {
    for (const proto of DEFAULT_ZAVORTH_TASKS) {
      const shouldLoad =
        proto.id === 'session_main' || this.settings.activeIntegrations.includes(proto.id);
      const idx = this.tasks.findIndex((t) => t.id === proto.id);
      if (shouldLoad && idx < 0) this.tasks.push({ ...proto, steps: [] });
      if (!shouldLoad && idx >= 0) this.tasks.splice(idx, 1);
    }
    const order = DEFAULT_ZAVORTH_TASKS.map((t) => t.id);
    this.tasks.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    if (!this.focusId) this.focusId = 'session_main';
    this.notify();
  }

  defaultView(): IslandViewName {
    return this.tasks.length === 0 ? 'empty' : 'overview';
  }
}

export const State = new AppState();
