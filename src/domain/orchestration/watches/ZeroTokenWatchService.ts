import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';

import type {
  WatchEvaluationResult,
  WatchKind,
  WatchSuppressedReason,
  WatchTargetConfig,
} from '../../shared/ports/executionPorts.js';

export interface WatchProbeSnapshot {
  digest: string;
  detail: string;
}

export interface WatchProbePort {
  probeFile(config: WatchTargetConfig): Promise<WatchProbeSnapshot>;
  probePort(config: WatchTargetConfig): Promise<WatchProbeSnapshot>;
  probeCommand(config: WatchTargetConfig): Promise<WatchProbeSnapshot>;
}

export interface ZeroTokenWatchServiceOptions {
  probes?: Partial<WatchProbePort>;
  now?: () => number;
  onWake?: (result: WatchEvaluationResult) => Promise<void> | void;
  defaultPollIntervalMs?: number;
}

interface WatchRuntimeState {
  config: NormalizedWatchConfig;
  baselineDigest: string | null;
  pendingDigest: string | null;
  pendingSinceMs: number | null;
  lastWakeAtMs: number | null;
  lastCheckedAtMs: number | null;
  lastRebaselinedAtMs: number | null;
  wakeCount: number;
  evaluating: boolean;
}

interface NormalizedWatchConfig extends WatchTargetConfig {
  debounceMs: number;
  cooldownMs: number;
  timeoutMs: number;
  enabled: boolean;
}

function sha256Text(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

function validateWatchConfig(config: WatchTargetConfig): NormalizedWatchConfig {
  const id = config.id.trim();
  if (!id) {
    throw new Error('Watch id must be a non-empty string.');
  }
  const target = config.target.trim();
  if (!target) {
    throw new Error(`Watch "${id}" target must be a non-empty string.`);
  }
  if (!Number.isInteger(config.maxWakes) || config.maxWakes < 0) {
    throw new Error(`Watch "${id}" maxWakes must be a non-negative integer.`);
  }
  const debounceMs = config.debounceMs ?? 0;
  const cooldownMs = config.cooldownMs ?? 0;
  const defaultTimeoutMs = config.kind === 'command' ? 10_000 : 2000;
  const timeoutMs = config.timeoutMs ?? defaultTimeoutMs;
  if (!Number.isFinite(debounceMs) || debounceMs < 0) {
    throw new Error(`Watch "${id}" debounceMs must be non-negative.`);
  }
  if (!Number.isFinite(cooldownMs) || cooldownMs < 0) {
    throw new Error(`Watch "${id}" cooldownMs must be non-negative.`);
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error(`Watch "${id}" timeoutMs must be positive.`);
  }
  if (config.kind === 'port') {
    const port = config.port ?? Number(target);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`Port watch "${id}" requires a valid TCP port (1-65535).`);
    }
  }
  return {
    ...config,
    id,
    target,
    debounceMs,
    cooldownMs,
    timeoutMs,
    enabled: config.enabled ?? true,
  };
}

async function probeFileDefault(config: WatchTargetConfig): Promise<WatchProbeSnapshot> {
  const resolved = config.cwd ? path.resolve(config.cwd, config.target) : path.resolve(config.target);
  try {
    const stat = await fs.stat(resolved);
    if (stat.isDirectory()) {
      const entries = await fs.readdir(resolved, { withFileTypes: true });
      const summary = await Promise.all(
        entries
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name))
          .map(async (entry) => {
            const fullPath = path.join(resolved, entry.name);
            const entryStat = await fs.stat(fullPath).catch(() => null);
            return `${entry.name}:${entry.isDirectory() ? 'dir' : 'file'}:${entryStat?.size ?? -1}:${entryStat?.mtimeMs ?? -1}`;
          }),
      );
      const joined = summary.join('\n');
      return {
        digest: sha256Text(`dir:${joined}`),
        detail: `dir:${entries.length}`,
      };
    }
    const content = await fs.readFile(resolved);
    const contentHash = createHash('sha256').update(content).digest('hex');
    return {
      digest: sha256Text(`file:${stat.size}:${contentHash}`),
      detail: `file:${stat.size}B`,
    };
  } catch (error: unknown) {
    const code = (error as NodeJS.ErrnoException).code ?? 'ERROR';
    if (code === 'ENOENT') {
      return { digest: sha256Text(`missing:${resolved}`), detail: 'missing' };
    }
    throw error;
  }
}

async function probePortDefault(config: WatchTargetConfig): Promise<WatchProbeSnapshot> {
  const host = (config.host ?? '127.0.0.1').trim() || '127.0.0.1';
  const port = config.port ?? Number(config.target);
  const timeoutMs = config.timeoutMs ?? 1500;

  return new Promise<WatchProbeSnapshot>((resolve) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (status: string): void => {
      if (settled) return;
      settled = true;
      socket.removeAllListeners();
      socket.destroy();
      resolve({
        digest: sha256Text(`port:${host}:${port}:${status}`),
        detail: `${host}:${port}:${status}`,
      });
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish('open'));
    socket.once('timeout', () => finish('timeout'));
    socket.once('error', (err: NodeJS.ErrnoException) => {
      finish(`closed:${err.code ?? 'ERR'}`);
    });
    socket.connect(port, host);
  });
}

async function probeCommandDefault(config: WatchTargetConfig): Promise<WatchProbeSnapshot> {
  const timeoutMs = config.timeoutMs ?? 5000;
  const args = config.args ? [...config.args] : [];
  const cwd = config.cwd;

  return new Promise<WatchProbeSnapshot>((resolve, reject) => {
    const child = spawn(config.target, args, {
      cwd,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);
    timer.unref?.();

    child.stdout?.on('data', (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr?.on('data', (chunk: Buffer) => stderrChunks.push(chunk));

    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });

    child.once('close', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        reject(new Error(`Watch command "${config.target}" timed out after ${timeoutMs}ms.`));
        return;
      }
      const stdout = Buffer.concat(stdoutChunks).toString('utf8');
      const stderr = Buffer.concat(stderrChunks).toString('utf8');
      const payload = `exit:${code ?? -1}\nstdout:${stdout}\nstderr:${stderr}`;
      resolve({
        digest: sha256Text(payload),
        detail: `exit=${code ?? 'null'},bytes=${stdout.length}`,
      });
    });
  });
}

/**
 * Deterministic zero-token watch runtime for file, port, and command triggers.
 * Performs no LLM calls while probed state matches baseline, applies debounce and
 * cooldown to absorb bursts, enforces per-watch wake caps, and supports turn-end
 * re-baselining so agent edits do not self-trigger a feedback loop.
 */
export class ZeroTokenWatchService {
  private readonly watches = new Map<string, WatchRuntimeState>();
  private readonly probes: WatchProbePort;
  private readonly now: () => number;
  private readonly onWake?: (result: WatchEvaluationResult) => Promise<void> | void;
  private readonly defaultPollIntervalMs: number;
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: ZeroTokenWatchServiceOptions = {}) {
    this.probes = {
      probeFile: options.probes?.probeFile ?? probeFileDefault,
      probePort: options.probes?.probePort ?? probePortDefault,
      probeCommand: options.probes?.probeCommand ?? probeCommandDefault,
    };
    this.now = options.now ?? (() => Date.now());
    this.onWake = options.onWake;
    this.defaultPollIntervalMs = options.defaultPollIntervalMs ?? 2000;
  }

  public registerWatch(config: WatchTargetConfig, initialBaselineDigest?: string): void {
    const normalized = validateWatchConfig(config);
    this.watches.set(normalized.id, {
      config: normalized,
      baselineDigest: initialBaselineDigest ?? null,
      pendingDigest: null,
      pendingSinceMs: null,
      lastWakeAtMs: null,
      lastCheckedAtMs: null,
      lastRebaselinedAtMs: null,
      wakeCount: 0,
      evaluating: false,
    });
  }

  public unregisterWatch(watchId: string): boolean {
    return this.watches.delete(watchId);
  }

  public listWatchIds(): string[] {
    return Array.from(this.watches.keys());
  }

  public getWatchState(watchId: string): {
    baselineDigest: string | null;
    wakeCount: number;
    remainingWakes: number;
    lastWakeAtMs: number | null;
    lastRebaselinedAtMs: number | null;
  } | null {
    const state = this.watches.get(watchId);
    if (!state) return null;
    return {
      baselineDigest: state.baselineDigest,
      wakeCount: state.wakeCount,
      remainingWakes: Math.max(0, state.config.maxWakes - state.wakeCount),
      lastWakeAtMs: state.lastWakeAtMs,
      lastRebaselinedAtMs: state.lastRebaselinedAtMs,
    };
  }

  public async initializeBaseline(watchId: string): Promise<string> {
    const state = this.requireWatch(watchId);
    const snapshot = await this.runProbe(state.config);
    state.baselineDigest = snapshot.digest;
    state.pendingDigest = null;
    state.pendingSinceMs = null;
    return snapshot.digest;
  }

  public async rebaselineAfterTurn(watchId?: string): Promise<void> {
    const nowMs = this.now();
    const targets = watchId ? [this.requireWatch(watchId)] : Array.from(this.watches.values());
    for (const state of targets) {
      const snapshot = await this.runProbe(state.config);
      state.baselineDigest = snapshot.digest;
      state.pendingDigest = null;
      state.pendingSinceMs = null;
      state.lastRebaselinedAtMs = nowMs;
    }
  }

  public async evaluateWatch(watchId: string, nowOverrideMs?: number): Promise<WatchEvaluationResult> {
    const state = this.requireWatch(watchId);
    const checkedAtMs = nowOverrideMs ?? this.now();
    state.lastCheckedAtMs = checkedAtMs;

    if (!state.config.enabled) {
      return this.buildSuppressedResult(state, checkedAtMs, 'disabled', state.baselineDigest ?? '', false);
    }
    if (state.evaluating) {
      return this.buildSuppressedResult(state, checkedAtMs, 'unchanged', state.baselineDigest ?? '', false);
    }

    state.evaluating = true;
    try {
      const snapshot = await this.runProbe(state.config);
      return await this.processProbeSnapshot(state, snapshot, checkedAtMs);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        watchId: state.config.id,
        kind: state.config.kind,
        changed: false,
        wakeAllowed: false,
        suppressedReason: 'probe-error',
        digest: state.baselineDigest ?? '',
        previousDigest: state.baselineDigest,
        wakeCount: state.wakeCount,
        remainingWakes: Math.max(0, state.config.maxWakes - state.wakeCount),
        llmCallsTriggered: 0,
        checkedAtMs,
        error: message,
      };
    } finally {
      state.evaluating = false;
    }
  }

  public async evaluateAll(nowOverrideMs?: number): Promise<WatchEvaluationResult[]> {
    const results: WatchEvaluationResult[] = [];
    for (const watchId of this.watches.keys()) {
      results.push(await this.evaluateWatch(watchId, nowOverrideMs));
    }
    return results;
  }

  public startPolling(intervalMs = this.defaultPollIntervalMs): void {
    if (this.pollTimer) return;
    const boundedInterval = Math.max(100, intervalMs);
    this.pollTimer = setInterval(() => {
      void this.evaluateAll().catch(() => {
        // Probe errors are surfaced via WatchEvaluationResult.error per watch.
      });
    }, boundedInterval);
    this.pollTimer.unref?.();
  }

  public stopPolling(): void {
    if (!this.pollTimer) return;
    clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  public isPolling(): boolean {
    return this.pollTimer !== null;
  }

  private requireWatch(watchId: string): WatchRuntimeState {
    const state = this.watches.get(watchId);
    if (!state) {
      throw new Error(`Watch "${watchId}" is not registered.`);
    }
    return state;
  }

  private async runProbe(config: NormalizedWatchConfig): Promise<WatchProbeSnapshot> {
    const kind: WatchKind = config.kind;
    if (kind === 'file') return this.probes.probeFile(config);
    if (kind === 'port') return this.probes.probePort(config);
    if (kind === 'command') return this.probes.probeCommand(config);
    throw new Error(`Unsupported watch kind: ${String(kind)}`);
  }

  private async processProbeSnapshot(
    state: WatchRuntimeState,
    snapshot: WatchProbeSnapshot,
    checkedAtMs: number,
  ): Promise<WatchEvaluationResult> {
    if (state.baselineDigest === null) {
      state.baselineDigest = snapshot.digest;
      return this.buildSuppressedResult(
        state,
        checkedAtMs,
        'unchanged',
        snapshot.digest,
        false,
        snapshot.detail,
      );
    }

    if (snapshot.digest === state.baselineDigest) {
      state.pendingDigest = null;
      state.pendingSinceMs = null;
      return this.buildSuppressedResult(
        state,
        checkedAtMs,
        'unchanged',
        snapshot.digest,
        false,
        snapshot.detail,
      );
    }

    if (state.wakeCount >= state.config.maxWakes) {
      return this.buildSuppressedResult(
        state,
        checkedAtMs,
        'max-wakes-reached',
        snapshot.digest,
        true,
        snapshot.detail,
      );
    }

    if (state.config.debounceMs > 0) {
      if (state.pendingDigest !== snapshot.digest || state.pendingSinceMs === null) {
        state.pendingDigest = snapshot.digest;
        state.pendingSinceMs = checkedAtMs;
        return this.buildSuppressedResult(
          state,
          checkedAtMs,
          'debounce',
          snapshot.digest,
          true,
          snapshot.detail,
        );
      }
      if (checkedAtMs - state.pendingSinceMs < state.config.debounceMs) {
        return this.buildSuppressedResult(
          state,
          checkedAtMs,
          'debounce',
          snapshot.digest,
          true,
          snapshot.detail,
        );
      }
    }

    if (
      state.config.cooldownMs > 0 &&
      state.lastWakeAtMs !== null &&
      checkedAtMs - state.lastWakeAtMs < state.config.cooldownMs
    ) {
      return this.buildSuppressedResult(
        state,
        checkedAtMs,
        'cooldown',
        snapshot.digest,
        true,
        snapshot.detail,
      );
    }

    const previousDigest = state.baselineDigest;
    state.baselineDigest = snapshot.digest;
    state.pendingDigest = null;
    state.pendingSinceMs = null;
    state.lastWakeAtMs = checkedAtMs;
    state.wakeCount += 1;

    const result: WatchEvaluationResult = {
      watchId: state.config.id,
      kind: state.config.kind,
      changed: true,
      wakeAllowed: true,
      digest: snapshot.digest,
      previousDigest,
      wakeCount: state.wakeCount,
      remainingWakes: Math.max(0, state.config.maxWakes - state.wakeCount),
      llmCallsTriggered: 0,
      checkedAtMs,
      detail: snapshot.detail,
    };

    if (this.onWake) {
      await this.onWake(result);
    }
    return result;
  }

  private buildSuppressedResult(
    state: WatchRuntimeState,
    checkedAtMs: number,
    suppressedReason: WatchSuppressedReason,
    digest: string,
    changed: boolean,
    detail?: string,
  ): WatchEvaluationResult {
    return {
      watchId: state.config.id,
      kind: state.config.kind,
      changed,
      wakeAllowed: false,
      suppressedReason,
      digest,
      previousDigest: state.baselineDigest,
      wakeCount: state.wakeCount,
      remainingWakes: Math.max(0, state.config.maxWakes - state.wakeCount),
      llmCallsTriggered: 0,
      checkedAtMs,
      detail,
    };
  }
}
