import { AgentExecutionTask } from './AgentExecutionTask';
import {
  ZAVORTH_ORB_SKINS,
  type OrbSkin,
} from '../../../../../../packages/mascot-engine/src/index';
import {
  categorizeToolId,
  contextCategoryLabel,
  humanizeContextLabel,
  isContextCategoryId,
  normalizeContextTarget,
  resolveContextColor,
  type ContextColorBinding,
  type ContextColorResolution,
  type ToolContextCategory,
} from './context-color';
import {
  isIslandSetContextColorParams,
  type IslandSetContextColorResult,
} from './island-tools';
import { generateTransientSkinFromColor, isValidOrbSkinShape, parseColorLiteral, rgbToHex } from './skin-generator';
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
  /** Model that produced this assistant row (raw session.info model id).
   *  Assistant rows only; optional so legacy payloads without it stay valid. */
  model?: string;
}

/** Live token-delta sample surfaced by the bridge through payload.liveDiff. */
export interface LiveDiffSample {
  added: number;
  removed: number;
  snippet?: string;
}

/** Plan saturation snapshot surfaced by the bridge through payload.planUsage. */
export interface PlanUsageSnapshot {
  saturated: boolean;
  windowLabel?: string;
  tokensUsed?: number;
  tokensLimit?: number;
}

export interface DockSettings {
  soundEnabled: boolean;
  soundVolume: number;
  autoCloseInterval: number;
  absenceInterval: number;
  skinDeck: OrbSkin;
  /** Operator context-telemetry bindings (driver overrides + category customs). */
  contextBindings: ContextColorBinding[];
}

export const INITIAL_DOCK_SETTINGS: DockSettings = {
  soundEnabled: true,
  soundVolume: 0.12,
  autoCloseInterval: 15,
  absenceInterval: 180,
  skinDeck: ZAVORTH_ORB_SKINS.emerald,
  contextBindings: [],
};

export const SKIN_DECK_STORAGE_KEY = 'zavorth.island.skin_deck';
export const CONTEXT_BINDINGS_STORAGE_KEY = 'zavorth.island.context_bindings';
export const DOCK_SETTINGS_STORAGE_KEY = 'zavorth.island.settings';

/** Persisted renderer-local dock preferences (sound + auto-collapse). */
interface PersistedDockSettings {
  soundEnabled?: boolean;
  soundVolume?: number;
  autoCloseInterval?: number;
}

const VOLUME_MIN = 0;
const VOLUME_MAX = 1;
const AUTO_CLOSE_MIN_SECONDS = 1;
const AUTO_CLOSE_MAX_SECONDS = 600;

/**
 * Fail-closed dock settings loader, same posture as the skin deck: a
 * corrupted payload or out-of-range scalar yields a clean partial default —
 * never an exception.
 */
export function readStoredDockSettings(): PersistedDockSettings {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DOCK_SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const candidate = parsed as Record<string, unknown>;
    const result: PersistedDockSettings = {};
    if (typeof candidate.soundEnabled === 'boolean') {
      result.soundEnabled = candidate.soundEnabled;
    }
    if (
      typeof candidate.soundVolume === 'number' &&
      candidate.soundVolume >= VOLUME_MIN &&
      candidate.soundVolume <= VOLUME_MAX
    ) {
      result.soundVolume = candidate.soundVolume;
    }
    if (
      typeof candidate.autoCloseInterval === 'number' &&
      candidate.autoCloseInterval >= AUTO_CLOSE_MIN_SECONDS &&
      candidate.autoCloseInterval <= AUTO_CLOSE_MAX_SECONDS
    ) {
      result.autoCloseInterval = candidate.autoCloseInterval;
    }
    return result;
  } catch {
    return {};
  }
}

function persistDockSettings(settings: DockSettings): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: PersistedDockSettings = {
      soundEnabled: settings.soundEnabled,
      soundVolume: settings.soundVolume,
      autoCloseInterval: settings.autoCloseInterval,
    };
    window.localStorage.setItem(DOCK_SETTINGS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Best-effort: a restricted storage context must not break the island.
  }
}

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

/** Per-entry validation: a corrupted binding is dropped, its siblings survive. */
function isValidContextBinding(value: unknown): value is ContextColorBinding {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.targetId !== 'string') return false;
  const target = candidate.targetId.trim();
  if (target.length === 0 || target.length > 64) return false;
  if (typeof candidate.baseColor !== 'string' || parseColorLiteral(candidate.baseColor) === null) {
    return false;
  }
  if (typeof candidate.label !== 'string' || candidate.label.length === 0 || candidate.label.length > 96) {
    return false;
  }
  if (candidate.isCategory !== undefined && typeof candidate.isCategory !== 'boolean') return false;
  return true;
}

/**
 * Fail-closed context binding loader: corrupted JSON, non-array payloads, or
 * individual invalid entries all resolve to a clean (possibly empty) default
 * — never an exception.
 */
export function readStoredContextBindings(): ContextColorBinding[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CONTEXT_BINDINGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidContextBinding);
  } catch {
    return [];
  }
}

function persistContextBindings(bindings: readonly ContextColorBinding[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CONTEXT_BINDINGS_STORAGE_KEY, JSON.stringify(bindings));
  } catch {
    // Best-effort: a restricted storage context must not break the island.
  }
}

/**
 * The orchestrator seed's identity colour — the island accent, the same value
 * the dock skin paints (`--z-dock-accent` in island.css). A task's colour is
 * identity data rather than chrome: the orb engines and the canvas painter
 * read it as a literal, so it lives here as a named constant instead of a
 * style literal.
 */
const ZAVORTH_SEED_COLOR = '#10B981';

/**
 * Transient context telemetry signal: which capability holds the wheel right
 * now, and the skin the orb paints while it does. Pure state — the presenter
 * applies `skin` to the mascot engines and reads the label/color for copy.
 */
export interface ActiveToolContext {
  toolId: string;
  category: ToolContextCategory;
  label: string;
  color: string;
  skin: OrbSkin;
}

export class DockStateStore {
  private listeners = new Set<() => void>();

  public tasks: AgentExecutionTask[] = [
    new AgentExecutionTask({
      id: 'session_main',
      name: 'Zavorth',
      color: ZAVORTH_SEED_COLOR,
      state: 'idle',
      steps: [],
      source: 'harness',
      role: 'Orchestrator',
    }),
  ];

  public activeView: DockViewType = 'overview';
  public focusedTaskId: string = 'session_main';
  public isPinned = false;
  public settings: DockSettings = {
    ...INITIAL_DOCK_SETTINGS,
    ...readStoredDockSettings(),
    skinDeck: readStoredSkinDeck(),
    contextBindings: readStoredContextBindings(),
  };

  public chatHistory: PromptChatMessage[] = [];
  public pendingApproval: HitlApprovalRequest | null = null;
  public droppedFile: { name: string; path?: string } | null = null;
  public fileDragOver = false;
  public uploadProgress = 0;
  public systemNote: string | null = null;
  /**
   * The level of the voice being heard, 0..1.
   *
   * Null when nothing is being heard: the island shows the waveform only
   * while the dictation is listening, and a bar frozen at the last level
   * would lie about a capture that already ended.
   */
  public voiceLevel: number | null = null;
  /**
   * The capabilities the operator still has to grant for the dictation.
   *
   * Empty when nothing is pending. The list comes from the runtime, which is
   * the one that checked the consent: the island never guesses which
   * permission is missing.
   */
  public voiceConsentScopes: string[] = [];
  public moodOverride: SentinelMood | null = null;
  public liveDiff: LiveDiffSample | null = null;
  public planUsage: PlanUsageSnapshot | null = null;
  public activeContext: ActiveToolContext | null = null;
  public searchQuery: string = '';
  public resultDetail: string = '';
  public mailItems: readonly { id: string; from: string; subject: string; preview: string; receivedAt: string; read?: boolean }[] = [];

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
      color: ZAVORTH_SEED_COLOR,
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

  // ── Persisted dock preferences (sound + auto-collapse) ───────────────────

  setSoundEnabled(enabled: boolean): void {
    this.settings.soundEnabled = enabled;
    persistDockSettings(this.settings);
    this.notify();
  }

  setSoundVolume(volume: number): void {
    this.settings.soundVolume = Math.max(VOLUME_MIN, Math.min(VOLUME_MAX, volume));
    persistDockSettings(this.settings);
    this.notify();
  }

  setAutoCloseInterval(seconds: number): void {
    this.settings.autoCloseInterval = Math.max(AUTO_CLOSE_MIN_SECONDS, Math.min(AUTO_CLOSE_MAX_SECONDS, seconds));
    persistDockSettings(this.settings);
    this.notify();
  }

  /** Entry point for the bridge lane: mirrors payload.liveDiff into the store. */
  setLiveDiff(sample: LiveDiffSample | null): void {
    this.liveDiff = sample;
    this.notify();
  }

  /** Entry point for the bridge lane: mirrors payload.planUsage into the store. */
  setPlanUsage(usage: PlanUsageSnapshot | null): void {
    this.planUsage = usage;
    this.notify();
  }

  // ── Context color telemetry (cascata de resolução) ────────────────────────

  /** Resolves the orb color for a running capability via the 4-rung cascade. */
  resolveContextOrbColor(toolId: string, category?: ToolContextCategory): ContextColorResolution {
    return resolveContextColor(
      this.settings.contextBindings,
      toolId,
      category,
      this.settings.skinDeck.glow,
    );
  }

  /**
   * Marks a capability as holding the wheel: resolves the cascade, derives
   * the transient OrbSkin, and signals the island. The base skin deck is
   * never clobbered — `clearTransientContext()` restores it. Fail-closed: an
   * unusable binding color can never throw here; resolution always ends on a
   * parseable color.
   */
  setTransientContext(toolId: string, category?: ToolContextCategory): void {
    const resolution = this.resolveContextOrbColor(toolId, category);
    this.activeContext = {
      toolId,
      category: category ?? categorizeToolId(toolId),
      label: resolution.label,
      color: resolution.color,
      skin: generateTransientSkinFromColor(resolution.color, resolution.label),
    };
    this.notify();
  }

  /** Releases the wheel: clears the signal so the orb returns to its base deck. */
  clearTransientContext(): void {
    if (!this.activeContext) return;
    this.activeContext = null;
    this.notify();
  }

  /**
   * `island_set_context_color` handler. Creates or updates a
   * ContextColorBinding, persists it, and re-applies the live skin when the
   * active context is the addressed target. Invalid input answers with a
   * typed failure and persists nothing — never throws.
   */
  handleSetContextColor(params: unknown): IslandSetContextColorResult {
    if (!isIslandSetContextColorParams(params)) {
      return {
        ok: false,
        code: 'invalid_target',
        message: 'Expected { target, color, label? } with non-empty string fields.',
      };
    }
    const target = normalizeContextTarget(params.target);
    if (target.length === 0 || target.length > 64) {
      return { ok: false, code: 'invalid_target', message: 'Target must be 1–64 characters.' };
    }
    const colorRgb = parseColorLiteral(params.color);
    if (!colorRgb) {
      return {
        ok: false,
        code: 'invalid_color',
        message: `Unrecognized color literal: "${params.color.slice(0, 32)}". Use hex or a CSS color name.`,
      };
    }
    const resolvedColor = rgbToHex(colorRgb);
    const isCategory = isContextCategoryId(target);
    const label = (params.label?.trim() ||
      (isCategory ? contextCategoryLabel(target as ToolContextCategory) : humanizeContextLabel(target))
    ).slice(0, 96);

    const binding: ContextColorBinding = {
      targetId: target,
      baseColor: resolvedColor,
      label,
      isCategory: isCategory ? true : undefined,
    };
    const existingIndex = this.settings.contextBindings.findIndex(
      (candidate) =>
        normalizeContextTarget(candidate.targetId) === target &&
        !!candidate.isCategory === isCategory,
    );
    if (existingIndex >= 0) {
      this.settings.contextBindings[existingIndex] = binding;
    } else {
      this.settings.contextBindings.push(binding);
    }
    persistContextBindings(this.settings.contextBindings);

    // Re-apply live when the active context is the addressed target: the
    // orb repaints immediately under the operator's new binding.
    if (
      this.activeContext &&
      (normalizeContextTarget(this.activeContext.toolId) === target ||
        (isCategory && this.activeContext.category === target))
    ) {
      this.setTransientContext(this.activeContext.toolId, this.activeContext.category);
      return {
        ok: true,
        target,
        isCategory,
        resolvedColor,
        label: this.activeContext.label,
      };
    }

    this.notify();
    return { ok: true, target, isCategory, resolvedColor, label };
  }

  /** Removes every binding addressing `target` (driver or category flavor). */
  removeContextBinding(target: string): void {
    const normalized = normalizeContextTarget(target);
    const before = this.settings.contextBindings.length;
    this.settings.contextBindings = this.settings.contextBindings.filter(
      (binding) => normalizeContextTarget(binding.targetId) !== normalized,
    );
    if (this.settings.contextBindings.length === before) return;
    persistContextBindings(this.settings.contextBindings);

    if (
      this.activeContext &&
      (normalizeContextTarget(this.activeContext.toolId) === normalized ||
        this.activeContext.category === normalized)
    ) {
      this.setTransientContext(this.activeContext.toolId, this.activeContext.category);
    } else {
      this.notify();
    }
  }
}

export const DockStore = new DockStateStore();
