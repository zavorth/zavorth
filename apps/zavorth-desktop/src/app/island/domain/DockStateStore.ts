import { AgentExecutionTask } from './AgentExecutionTask';
import { ZAVORTH_ORB_SKINS, type OrbSkin } from '../../../../../../packages/mascot-engine/src/index';
import { isValidOrbSkinShape } from './skin-generator';
import type { DockViewType, SentinelMood } from './types';

export interface HitlApprovalRequest {
  requestId: string;
  sessionId: string;
  tool: string;
  command: string;
  description?: string;
  serverRequestId?: string;
  diffSnippet?: string;
}

export interface PromptChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
}

export interface DockSettings {
  soundEnabled: boolean;
  soundVolume: number;
  autoCloseInterval: number;
  absenceInterval: number;
  skinDeck: OrbSkin;
}

export const INITIAL_DOCK_SETTINGS: DockSettings = {
  soundEnabled: true,
  soundVolume: 0.12,
  autoCloseInterval: 15,
  absenceInterval: 180,
  skinDeck: ZAVORTH_ORB_SKINS.emerald,
};

export const SKIN_DECK_STORAGE_KEY = 'zavorth.island.skin_deck';

export function readStoredSkinDeck(): OrbSkin {
  if (typeof window === 'undefined') return ZAVORTH_ORB_SKINS.emerald;
  try {
    const raw = window.localStorage.getItem(SKIN_DECK_STORAGE_KEY);
    if (!raw) return ZAVORTH_ORB_SKINS.emerald;
    const parsed: unknown = JSON.parse(raw);
    return isValidOrbSkinShape(parsed) ? parsed : ZAVORTH_ORB_SKINS.emerald;
  } catch {
    return ZAVORTH_ORB_SKINS.emerald;
  }
}

function persistSkinDeck(skin: OrbSkin): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SKIN_DECK_STORAGE_KEY, JSON.stringify(skin));
  } catch {
    // Best-effort: a restricted storage context must not break the island.
  }
}

export class DockStateStore {
  private listeners = new Set<() => void>();

  public tasks: AgentExecutionTask[] = [
    new AgentExecutionTask({
      id: 'session_main',
      name: 'Zavorth',
      color: '#10B981',
      state: 'idle',
      steps: [],
      source: 'harness',
      role: 'Orchestrator',
    }),
  ];

  public activeView: DockViewType = 'overview';
  public focusedTaskId: string = 'session_main';
  public isPinned = false;
  public settings: DockSettings = { ...INITIAL_DOCK_SETTINGS, skinDeck: readStoredSkinDeck() };

  public chatHistory: PromptChatMessage[] = [];
  public pendingApproval: HitlApprovalRequest | null = null;
  public droppedFile: { name: string; path?: string } | null = null;
  public fileDragOver = false;
  public uploadProgress = 0;
  public systemNote: string | null = null;
  public moodOverride: SentinelMood | null = null;

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (err) {
        console.error('DockStateStore listener error:', err);
      }
    }
  }

  get focusTask(): AgentExecutionTask | null {
    return this.tasks.find((t) => t.id === this.focusedTaskId) ?? this.tasks[0] ?? null;
  }

  get otherTasks(): AgentExecutionTask[] {
    return this.tasks.filter((t) => t.id !== this.focusedTaskId);
  }

  setFocusTask(id: string): void {
    this.focusedTaskId = id;
    this.notify();
  }

  setView(view: DockViewType): void {
    this.activeView = view;
    this.notify();
  }

  resolveDefaultView(): DockViewType {
    if (this.pendingApproval) return 'approval';
    if (this.tasks.length === 0) return 'empty';
    return 'overview';
  }

  upsertTask(task: AgentExecutionTask): void {
    const existingIndex = this.tasks.findIndex((t) => t.id === task.id);
    if (existingIndex >= 0) {
      this.tasks[existingIndex] = task;
    } else {
      this.tasks.push(task);
    }
    this.notify();
  }

  updateTaskState(id: string, state: AgentExecutionTask['state'], statusText?: string): void {
    const target = this.tasks.find((t) => t.id === id);
    if (!target) return;
    this.upsertTask(target.withState(state, statusText));
  }

  appendTaskStep(id: string, step: string): void {
    const target = this.tasks.find((t) => t.id === id);
    if (!target) return;
    this.upsertTask(target.withAppendedStep(step));
  }

  setSubagentTasks(subagents: readonly AgentExecutionTask[]): void {
    const mainTask = this.tasks.find((t) => t.id === 'session_main') ?? new AgentExecutionTask({
      id: 'session_main',
      name: 'Zavorth',
      color: '#10B981',
      state: 'idle',
      steps: [],
      source: 'harness',
      role: 'Orchestrator',
    });

    this.tasks = [mainTask, ...subagents];
    if (!this.tasks.some((t) => t.id === this.focusedTaskId)) {
      this.focusedTaskId = 'session_main';
    }
    this.notify();
  }

  applySkinDeck(skin: OrbSkin): void {
    if (!isValidOrbSkinShape(skin)) return;
    this.settings.skinDeck = skin;
    persistSkinDeck(skin);
    this.notify();
  }
}

export const DockStore = new DockStateStore();
