/**
 * Behavioral capability tracker: learns whether a model emits native
 * tool_calls or needs emulated invocations by observing real responses.
 * No hardcoded model map — purely evidence-driven, with these invariants:
 *
 *  - Canonical identity: routes for the same underlying model share base
 *    evidence even when providers label it differently.
 *  - Share by default, split on divergence: provider-specific state is only
 *    materialized when observations contradict the shared base track, which
 *    covers proxies that strip or alter native tool calling.
 *  - No single-sample labeling: a track resolves only after the minimum
 *    sample count, and any contradictory observation against a settled
 *    track drops confidence and revalidates instead of silently flipping.
 *  - Long memory: evidence persists across restarts and does not expire on
 *    short TTLs; TTL exists for compliance cleanup, not for forgetting.
 */

import fs from 'fs';
import path from 'path';
import { logger } from '../../../../logger.js';
import { resolveModelIdentity } from './ModelIdentityResolver.js';

export type ToolCallingTrack = 'native' | 'emulated' | 'unknown';

export type ToolCallingTrackMode = 'auto' | 'native' | 'emulated';

export type ToolCallingObservation = {
  providerName: string;
  modelName: string | null;
  hadNativeToolCalls: boolean;
  hadEmulatedToolCalls: boolean;
  /** Dialect signature observed in emulated extraction, when any. */
  dialect?: string | null;
};

type TrackState = {
  nativeCount: number;
  emulatedCount: number;
  plainCount: number;
  lastObservedAt: number;
  lastDialect: string | null;
};

type PersistedState = Record<string, TrackState>;

export type ToolCallingEvidence = {
  track: ToolCallingTrack;
  observedAtMs: number;
  expiresAtMs: number;
  /** 0..1. Dominant count over total signal count; 0 when unknown. */
  confidence: number;
  /** Last emulated dialect signature observed for this identity, if any. */
  dialect: string | null;
  /** True when this evidence comes from a provider-divergence overlay key. */
  providerOverlay: boolean;
};

const DEFAULT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_MIN_SAMPLES = 3;
const DEFAULT_OVERLAY_MIN_SAMPLES = 2;
const STATE_FILE_RELATIVE = path.join('data', 'runtime', 'model-tool-calling-capabilities.json');

function findProjectRootCwd(): string {
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, 'data'))) {
    return cwd;
  }
  return path.resolve(cwd);
}

export class ModelToolCallingCapabilityTracker {
  private static instance: ModelToolCallingCapabilityTracker | null = null;

  private readonly states = new Map<string, TrackState>();
  private readonly ttlMs: number;
  private readonly minSamples: number;
  private readonly overlayMinSamples: number;
  private readonly forcedMode: ToolCallingTrackMode;
  private readonly stateFilePath: string | null;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  private constructor(runtime: {
    ttlMs?: number;
    minSamples?: number;
    overlayMinSamples?: number;
    forcedMode?: ToolCallingTrackMode;
    stateFilePath?: string | null;
  } = {}) {
    this.ttlMs = runtime.ttlMs ?? DEFAULT_TTL_MS;
    this.minSamples = Math.max(1, runtime.minSamples ?? DEFAULT_MIN_SAMPLES);
    this.overlayMinSamples = Math.max(1, runtime.overlayMinSamples ?? DEFAULT_OVERLAY_MIN_SAMPLES);
    this.forcedMode = runtime.forcedMode ?? this.resolveForcedModeFromEnv();
    this.stateFilePath = runtime.stateFilePath === null
      ? null
      : runtime.stateFilePath || this.resolveDefaultStateFilePath();
    this.loadPersistedState();
  }

  public static getInstance(runtime?: {
    ttlMs?: number;
    minSamples?: number;
    overlayMinSamples?: number;
    forcedMode?: ToolCallingTrackMode;
    stateFilePath?: string | null;
  }): ModelToolCallingCapabilityTracker {
    if (!ModelToolCallingCapabilityTracker.instance) {
      ModelToolCallingCapabilityTracker.instance = new ModelToolCallingCapabilityTracker(runtime);
    }
    return ModelToolCallingCapabilityTracker.instance;
  }

  public static resetForTests(): void {
    if (ModelToolCallingCapabilityTracker.instance?.persistTimer) {
      clearTimeout(ModelToolCallingCapabilityTracker.instance.persistTimer);
      ModelToolCallingCapabilityTracker.instance.persistTimer = null;
    }
    ModelToolCallingCapabilityTracker.instance = null;
  }

  private resolveDefaultStateFilePath(): string {
    if (process.env.ZAVORTH_CAPABILITY_STATE_FILE) {
      return path.resolve(process.env.ZAVORTH_CAPABILITY_STATE_FILE);
    }
    return path.join(findProjectRootCwd(), STATE_FILE_RELATIVE);
  }

  private resolveForcedModeFromEnv(): ToolCallingTrackMode {
    const raw = String(process.env.ZAVORTH_TOOL_CALLING_MODE || '').trim().toLowerCase();
    if (raw === 'native') return 'native';
    if (raw === 'emulated') return 'emulated';
    return 'auto';
  }

  private baseKeyFor(modelName: string | null): string {
    return `model:${resolveModelIdentity(modelName).canonicalName}`;
  }

  private overlayKeyFor(providerName: string, modelName: string | null): string {
    const provider = providerName.trim().toLowerCase() || 'unknown';
    return `${provider}@${this.baseKeyFor(modelName)}`;
  }

  public record(observation: ToolCallingObservation): ToolCallingTrack {
    const baseKey = this.baseKeyFor(observation.modelName);
    const now = Date.now();

    this.mutate(baseKey, now, observation);

    const baseState = this.states.get(baseKey);
    const baseTrack = baseState ? this.resolveTrackFromState(baseState, this.minSamples) : 'unknown';
    const contradictsNative = baseTrack === 'native' && observation.hadEmulatedToolCalls && !observation.hadNativeToolCalls;
    const contradictsEmulated = baseTrack === 'emulated' && observation.hadNativeToolCalls && !observation.hadEmulatedToolCalls;
    if (contradictsNative || contradictsEmulated) {
      this.mutate(this.overlayKeyFor(observation.providerName, observation.modelName), now, observation);
    }

    this.schedulePersist();
    return this.getTrack(observation.providerName, observation.modelName);
  }

  private mutate(key: string, now: number, observation: ToolCallingObservation): void {
    const current = this.states.get(key) || {
      nativeCount: 0,
      emulatedCount: 0,
      plainCount: 0,
      lastObservedAt: now,
      lastDialect: null,
    };
    const next: TrackState = {
      nativeCount: current.nativeCount + (observation.hadNativeToolCalls ? 1 : 0),
      emulatedCount: current.emulatedCount + (observation.hadEmulatedToolCalls ? 1 : 0),
      plainCount: current.plainCount + (!observation.hadNativeToolCalls && !observation.hadEmulatedToolCalls ? 1 : 0),
      lastObservedAt: now,
      lastDialect: observation.dialect ?? current.lastDialect,
    };
    this.states.set(key, next);
  }

  private isFresh(state: TrackState, now: number): boolean {
    return now - state.lastObservedAt <= this.ttlMs;
  }

  public getTrack(providerName: string, modelName?: string | null): ToolCallingTrack {
    if (this.forcedMode !== 'auto') {
      return this.forcedMode;
    }
    return this.resolveEvidence(providerName, modelName ?? null).track;
  }

  public getEvidence(
    providerName: string,
    modelName?: string | null,
  ): ToolCallingEvidence | null {
    if (this.forcedMode !== 'auto') {
      const now = Date.now();
      return {
        track: this.forcedMode,
        observedAtMs: now,
        expiresAtMs: now + this.ttlMs,
        confidence: 1,
        dialect: null,
        providerOverlay: false,
      };
    }
    const resolved = this.resolveEvidenceEntry(providerName, modelName ?? null);
    return resolved;
  }

  private resolveEvidence(providerName: string, modelName: string | null): { track: ToolCallingTrack } {
    const evidence = this.resolveEvidenceEntry(providerName, modelName);
    return { track: evidence?.track ?? 'unknown' };
  }

  private resolveEvidenceEntry(providerName: string, modelName: string | null): ToolCallingEvidence | null {
    const now = Date.now();

    const overlay = this.states.get(this.overlayKeyFor(providerName, modelName));
    if (overlay && this.isFresh(overlay, now)) {
      const track = this.resolveTrackFromState(overlay, this.overlayMinSamples);
      if (track !== 'unknown') {
        return this.toEvidence(overlay, now, track, true);
      }
    }

    const base = this.states.get(this.baseKeyFor(modelName));
    if (base && this.isFresh(base, now)) {
      const track = this.resolveTrackFromState(base, this.minSamples);
      if (track !== 'unknown') {
        return this.toEvidence(base, now, track, false);
      }
      return this.toEvidence(base, now, 'unknown', false);
    }

    return null;
  }

  private toEvidence(state: TrackState, now: number, track: ToolCallingTrack, providerOverlay: boolean): ToolCallingEvidence {
    return {
      track,
      observedAtMs: state.lastObservedAt,
      expiresAtMs: state.lastObservedAt + this.ttlMs,
      confidence: this.computeConfidence(state),
      dialect: state.lastDialect,
      providerOverlay,
    };
  }

  private computeConfidence(state: TrackState): number {
    const total = state.nativeCount + state.emulatedCount + state.plainCount;
    if (total === 0) {
      return 0;
    }
    const dominant = Math.max(state.nativeCount, state.emulatedCount, state.plainCount);
    return Math.round((dominant / total) * 100) / 100;
  }

  public shouldInjectEmulationPrompt(providerName: string, modelName?: string | null): boolean {
    return this.getTrack(providerName, modelName) === 'emulated';
  }

  public shouldInjectMinimalHint(providerName: string, modelName?: string | null): boolean {
    return this.getTrack(providerName, modelName) === 'unknown';
  }

  private resolveTrackFromState(state: TrackState, requiredSamples: number): ToolCallingTrack {
    const signalCount = state.nativeCount + state.emulatedCount;
    if (signalCount < requiredSamples) {
      return 'unknown';
    }
    if (state.nativeCount > 0 && state.emulatedCount === 0) {
      return 'native';
    }
    if (state.emulatedCount > 0 && state.nativeCount === 0) {
      return 'emulated';
    }
    if (state.nativeCount > 0 && state.emulatedCount > 0) {
      return state.nativeCount >= state.emulatedCount ? 'native' : 'emulated';
    }
    return 'unknown';
  }

  private schedulePersist(): void {
    if (!this.stateFilePath) {
      return;
    }
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
    }
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.persistToDisk();
    }, 300);
  }

  private persistToDisk(): void {
    if (!this.stateFilePath) {
      return;
    }
    try {
      const payload: PersistedState = {};
      for (const [key, state] of this.states.entries()) {
        payload[key] = { ...state };
      }
      const dir = path.dirname(this.stateFilePath);
      fs.mkdirSync(dir, { recursive: true });
      const tempPath = `${this.stateFilePath}.tmp`;
      fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tempPath, this.stateFilePath);
    } catch (err: unknown) {
      logger.warn('[ModelToolCallingCapabilityTracker] Failed to persist capability state; in-memory state continues.', err);
    }
  }

  private loadPersistedState(): void {
    if (!this.stateFilePath || !fs.existsSync(this.stateFilePath)) {
      return;
    }
    try {
      const raw = fs.readFileSync(this.stateFilePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      for (const [key, state] of Object.entries(parsed)) {
        if (!state || typeof state !== 'object' || typeof state.nativeCount !== 'number') {
          continue;
        }
        const migratedKey = key.startsWith('model:') || key.includes('@model:')
          ? key
          : this.migrateLegacyKey(key);
        const migratedState: TrackState = {
          nativeCount: state.nativeCount,
          emulatedCount: state.emulatedCount || 0,
          plainCount: state.plainCount || 0,
          lastObservedAt: state.lastObservedAt || Date.now(),
          lastDialect: state.lastDialect ?? null,
        };
        const existing = this.states.get(migratedKey);
        this.states.set(migratedKey, existing ? this.mergeStates(existing, migratedState) : migratedState);
      }
    } catch (err: unknown) {
      logger.warn('[ModelToolCallingCapabilityTracker] Corrupt capability state file ignored; tracker starts fresh.', err);
    }
  }

  /** Legacy `provider:model` keys fold into the shared base (canonical) identity. */
  private migrateLegacyKey(key: string): string {
    const separatorIndex = key.indexOf(':');
    const rawModel = separatorIndex >= 0 ? key.slice(separatorIndex + 1) : key;
    return this.baseKeyFor(rawModel || null);
  }

  private mergeStates(a: TrackState, b: TrackState): TrackState {
    return {
      nativeCount: a.nativeCount + b.nativeCount,
      emulatedCount: a.emulatedCount + b.emulatedCount,
      plainCount: a.plainCount + b.plainCount,
      lastObservedAt: Math.max(a.lastObservedAt, b.lastObservedAt),
      lastDialect: b.lastDialect ?? a.lastDialect,
    };
  }
}
