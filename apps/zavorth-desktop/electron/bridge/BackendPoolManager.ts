import type { PoolLimitsConfig } from '../../src/core/contracts/IpcContracts.js';

export type PoolLimits = PoolLimitsConfig;

export const POOL_LIMITS_DEFAULTS: PoolLimits = {
  maxBackends: 3,
  idleMs: 10 * 60_000,
};

export const POOL_LIMITS_MIN: PoolLimits = {
  maxBackends: 1,
  idleMs: 60_000,
};

export const POOL_LIMITS_BOUNDS = {
  maxBackendsMax: 64,
  idleMsMax: 7 * 24 * 60 * 60_000,
} as const;

/** Keepalive freshness window (4 min) so transient missed 60s pings never evict an active backend. */
export const POOL_KEEPALIVE_FRESH_MS = 4 * 60_000;

/** Default bounded slot wait timeout (30s) kept below the renderer boot budget. */
export const POOL_SLOT_WAIT_MS = 30_000;

const DEFAULT_MAX_QUEUE_SIZE = 256;
const DEFAULT_REAPER_INTERVAL_MS = 60_000;

function clampMaxBackendsValue(value: number): number {
  return Math.min(
    POOL_LIMITS_BOUNDS.maxBackendsMax,
    Math.max(POOL_LIMITS_MIN.maxBackends, Math.floor(value)),
  );
}

function clampIdleMsValue(value: number): number {
  return Math.min(
    POOL_LIMITS_BOUNDS.idleMsMax,
    Math.max(POOL_LIMITS_MIN.idleMs, Math.floor(value)),
  );
}

/** Clamp a raw partial to the floors/ceilings; missing or non-finite keys fall back cleanly. */
export function clampPoolLimits(
  raw: Partial<PoolLimits>,
  fallback: PoolLimits = POOL_LIMITS_DEFAULTS,
): PoolLimits {
  const safeFallbackMax = Number.isFinite(fallback.maxBackends)
    ? clampMaxBackendsValue(fallback.maxBackends)
    : POOL_LIMITS_DEFAULTS.maxBackends;
  const safeFallbackIdle = Number.isFinite(fallback.idleMs)
    ? clampIdleMsValue(fallback.idleMs)
    : POOL_LIMITS_DEFAULTS.idleMs;

  const maxBackends =
    typeof raw.maxBackends === 'number' && Number.isFinite(raw.maxBackends)
      ? clampMaxBackendsValue(raw.maxBackends)
      : safeFallbackMax;

  const idleMs =
    typeof raw.idleMs === 'number' && Number.isFinite(raw.idleMs)
      ? clampIdleMsValue(raw.idleMs)
      : safeFallbackIdle;

  return { maxBackends, idleMs };
}

/** Parse and clamp a persisted JSON blob; unreadable input falls back to defaults. */
export function parsePoolLimits(json: string | null | undefined): PoolLimits {
  if (!json) {
    return { ...POOL_LIMITS_DEFAULTS };
  }

  try {
    const parsed = JSON.parse(json) as { maxBackends?: unknown; idleMs?: unknown } | null;
    return clampPoolLimits({
      maxBackends: typeof parsed?.maxBackends === 'number' ? parsed.maxBackends : undefined,
      idleMs: typeof parsed?.idleMs === 'number' ? parsed.idleMs : undefined,
    });
  } catch {
    return { ...POOL_LIMITS_DEFAULTS };
  }
}

/** Resolve and clamp pool limits from an injected environment map. */
export function readPoolLimitsFromEnv(
  env: Readonly<Record<string, string | undefined>>,
): PoolLimits {
  const rawMax = env.ZAVORTH_DESKTOP_POOL_MAX ? Number(env.ZAVORTH_DESKTOP_POOL_MAX) : undefined;
  const rawIdle = env.ZAVORTH_DESKTOP_POOL_IDLE_MS ? Number(env.ZAVORTH_DESKTOP_POOL_IDLE_MS) : undefined;
  return clampPoolLimits({
    maxBackends: rawMax !== undefined && Number.isFinite(rawMax) ? rawMax : undefined,
    idleMs: rawIdle !== undefined && Number.isFinite(rawIdle) ? rawIdle : undefined,
  });
}

export function readPoolKeepaliveFreshMsFromEnv(
  env: Readonly<Record<string, string | undefined>>,
): number | undefined {
  const raw = env.ZAVORTH_DESKTOP_POOL_KEEPALIVE_FRESH_MS?.trim();
  if (!raw) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

export type ReleaseLocalBackendSlot = () => void;

export type LocalBackendSpawnPriority = 'foreground' | 'background';

export interface LocalBackendSpawnRequest {
  readonly acquired: Promise<ReleaseLocalBackendSlot>;
  readonly cancel: () => boolean;
  readonly promote: (priority: LocalBackendSpawnPriority) => boolean;
  /** False when the slot was granted without waiting behind the queue. */
  readonly queued: boolean;
}

interface Waiter {
  readonly key: string;
  priority: LocalBackendSpawnPriority;
  readonly resolve: (release: ReleaseLocalBackendSlot) => void;
  readonly reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout> | null;
}

const slotWaitTimeoutMessage = (key: string): string =>
  `Local backend start for "${key}" timed out while waiting for a free slot.`;

/** Slot-wait timeout error; background hydrations set `silent` so call sites fail quietly. */
export class LocalBackendSlotWaitTimeoutError extends Error {
  readonly priority: LocalBackendSpawnPriority;
  readonly silent: boolean;

  constructor(key: string, priority: LocalBackendSpawnPriority) {
    const suffix = priority === 'background' ? ' (background)' : '';
    super(`${slotWaitTimeoutMessage(key)}${suffix}`);
    this.name = 'LocalBackendSlotWaitTimeoutError';
    this.priority = priority;
    this.silent = priority === 'background';
  }
}

export function isBackgroundSlotWaitTimeout(error: unknown): boolean {
  return error instanceof LocalBackendSlotWaitTimeoutError && error.silent;
}

/** Bounded-queue saturation error when max queued requests is reached. */
export class LocalBackendQueueFullError extends Error {
  readonly maxQueueSize: number;

  constructor(key: string, maxQueueSize: number) {
    super(`Local backend spawn queue for "${key}" is full (maxQueueSize=${maxQueueSize}).`);
    this.name = 'LocalBackendQueueFullError';
    this.maxQueueSize = maxQueueSize;
  }
}

/** Expected background control flow when a profile is backing off after saturation. */
export class BackgroundSlotRetryDeferredError extends Error {
  constructor(key: string) {
    super(`Local backend start for "${key}" is backing off after slot saturation.`);
    this.name = 'BackgroundSlotRetryDeferredError';
  }
}

export function isBackgroundSlotRetryDeferred(error: unknown): boolean {
  return error instanceof BackgroundSlotRetryDeferredError;
}

/** Per-profile exponential cooldown for background hydration after a pool-slot timeout. */
export class BackgroundSlotRetryBackoff {
  readonly #failures = new Map<string, { nextRetryAt: number; attempts: number }>();
  readonly #baseDelayMs: number;
  readonly #maxDelayMs: number;

  constructor({ baseDelayMs = 60_000, maxDelayMs = 15 * 60_000 } = {}) {
    if (
      !Number.isFinite(baseDelayMs) ||
      baseDelayMs < 1 ||
      !Number.isFinite(maxDelayMs) ||
      maxDelayMs < baseDelayMs
    ) {
      throw new RangeError('Background slot retry delays must be positive and ordered.');
    }

    this.#baseDelayMs = baseDelayMs;
    this.#maxDelayMs = maxDelayMs;
  }

  canAttempt(key: string, now = Date.now()): boolean {
    return (this.#failures.get(key)?.nextRetryAt ?? 0) <= now;
  }

  recordFailure(key: string, now = Date.now()): number {
    const attempts = (this.#failures.get(key)?.attempts ?? 0) + 1;
    const delay = Math.min(this.#baseDelayMs * 2 ** (attempts - 1), this.#maxDelayMs);
    this.#failures.set(key, { attempts, nextRetryAt: now + delay });
    return delay;
  }

  clear(key: string): void {
    this.#failures.delete(key);
  }
}

export async function releaseLocalBackendSlotAfterExit(
  release: ReleaseLocalBackendSlot,
  waitForExit: () => Promise<void>,
): Promise<void> {
  await waitForExit();
  release();
}

/**
 * Bounds local profile backends that are starting or running.
 *
 * A lease is reserved synchronously before any async start work and held until
 * the child exits or start fails. When `limit >= 2`, one slot is reserved for
 * foreground (user-open) requests so background hydration cannot saturate the pool.
 */
export class LocalBackendSpawnCoordinator {
  #limit: number;
  #activeForeground = 0;
  #activeBackground = 0;
  #queue: Waiter[] = [];
  readonly #maxQueueSize: number;

  constructor(limit: number, options?: { readonly maxQueueSize?: number }) {
    if (!Number.isInteger(limit) || limit < 1) {
      throw new RangeError('Local backend spawn limit must be a positive integer.');
    }
    const maxQueueSize = options?.maxQueueSize ?? DEFAULT_MAX_QUEUE_SIZE;
    if (maxQueueSize !== Infinity && (!Number.isInteger(maxQueueSize) || maxQueueSize < 0)) {
      throw new RangeError('Local backend spawn queue limit must be a non-negative integer.');
    }

    this.#limit = limit;
    this.#maxQueueSize = maxQueueSize;
  }

  get activeCount(): number {
    return this.#activeForeground + this.#activeBackground;
  }

  get limit(): number {
    return this.#limit;
  }

  get queuedCount(): number {
    return this.#queue.length;
  }

  setLimit(limit: number): void {
    if (!Number.isInteger(limit) || limit < 1) {
      throw new RangeError('Local backend spawn limit must be a positive integer.');
    }

    this.#limit = limit;
    this.#drain();
  }

  request(
    key: string,
    options: {
      readonly timeoutMs?: number;
      readonly priority?: LocalBackendSpawnPriority;
      readonly waitIfFull?: boolean;
    } = {},
  ): LocalBackendSpawnRequest {
    if (
      options.timeoutMs !== undefined &&
      (!Number.isFinite(options.timeoutMs) || options.timeoutMs < 1)
    ) {
      throw new RangeError('Local backend spawn timeout must be a positive number.');
    }

    const priority: LocalBackendSpawnPriority =
      options.priority === 'background' ? 'background' : 'foreground';

    // Synchronously reserve the lease before returning so concurrent callers in the same tick see it.
    if (this.#queue.length === 0 && this.#canGrant(priority)) {
      return {
        acquired: Promise.resolve(this.#grant(priority)),
        cancel: () => false,
        promote: () => false,
        queued: false,
      };
    }

    if (options.waitIfFull === false) {
      return {
        acquired: Promise.reject(new LocalBackendSlotWaitTimeoutError(key, priority)),
        cancel: () => false,
        promote: () => false,
        queued: false,
      };
    }

    if (this.#queue.length >= this.#maxQueueSize) {
      return {
        acquired: Promise.reject(new LocalBackendQueueFullError(key, this.#maxQueueSize)),
        cancel: () => false,
        promote: () => false,
        queued: false,
      };
    }

    let waiter!: Waiter;

    const acquired = new Promise<ReleaseLocalBackendSlot>((resolve, reject) => {
      waiter = { key, priority, resolve, reject, timer: null };
      this.#queue.push(waiter);

      if (options.timeoutMs !== undefined) {
        waiter.timer = setTimeout(() => {
          this.#rejectWaiter(waiter, this.#timeoutError(waiter));
        }, options.timeoutMs);
        waiter.timer.unref?.();
      }
    });

    this.#drain();

    return {
      acquired,
      cancel: () =>
        this.#rejectWaiter(
          waiter,
          new Error(`Local backend start for "${key}" was cancelled while queued.`),
        ),
      promote: (nextPriority: LocalBackendSpawnPriority) =>
        this.#promoteWaiter(waiter, nextPriority),
      queued: this.#queue.includes(waiter),
    };
  }

  acquire(key: string): Promise<ReleaseLocalBackendSlot> {
    return this.request(key).acquired;
  }

  #timeoutError(waiter: Waiter): Error {
    if (waiter.priority === 'background') {
      return new LocalBackendSlotWaitTimeoutError(waiter.key, 'background');
    }
    return new Error(slotWaitTimeoutMessage(waiter.key));
  }

  #backgroundLimit(): number {
    return this.#limit >= 2 ? this.#limit - 1 : this.#limit;
  }

  #canGrant(priority: LocalBackendSpawnPriority): boolean {
    if (this.activeCount >= this.#limit) {
      return false;
    }
    if (priority === 'background' && this.#activeBackground >= this.#backgroundLimit()) {
      return false;
    }
    return true;
  }

  #promoteWaiter(waiter: Waiter, priority: LocalBackendSpawnPriority): boolean {
    if (!this.#queue.includes(waiter)) {
      return false;
    }
    if (waiter.priority === priority) {
      return false;
    }
    waiter.priority = priority;
    this.#drain();
    return true;
  }

  #rejectWaiter(waiter: Waiter, error: Error): boolean {
    const index = this.#queue.indexOf(waiter);
    if (index === -1) {
      return false;
    }
    this.#queue.splice(index, 1);
    this.#clearTimer(waiter);
    waiter.reject(error);
    return true;
  }

  #clearTimer(waiter: Waiter): void {
    if (waiter.timer) {
      clearTimeout(waiter.timer);
      waiter.timer = null;
    }
  }

  #grant(priority: LocalBackendSpawnPriority): ReleaseLocalBackendSlot {
    if (priority === 'background') {
      this.#activeBackground += 1;
    } else {
      this.#activeForeground += 1;
    }

    let released = false;

    return () => {
      if (released) {
        return;
      }
      released = true;
      if (priority === 'background') {
        this.#activeBackground -= 1;
      } else {
        this.#activeForeground -= 1;
      }
      this.#drain();
    };
  }

  #takeWaiter(priority: LocalBackendSpawnPriority): Waiter | undefined {
    const index = this.#queue.findIndex((waiter) => waiter.priority === priority);
    if (index === -1) {
      return undefined;
    }
    return this.#queue.splice(index, 1)[0];
  }

  #drain(): void {
    while (this.#canGrant('foreground')) {
      const next = this.#takeWaiter('foreground');
      if (!next) break;
      this.#clearTimer(next);
      next.resolve(this.#grant('foreground'));
    }

    while (this.#canGrant('background')) {
      const next = this.#takeWaiter('background');
      if (!next) break;
      this.#clearTimer(next);
      next.resolve(this.#grant('background'));
    }
  }
}

export interface PoolEvictionEntry {
  readonly lastActiveAt?: null | number;
  readonly process?: unknown;
}

/**
 * Picks which pool keys the LRU cap should evict so at most `keep` spawned backends remain.
 * Excludes process-less remote descriptors and spares entries active within `freshMs`.
 */
export function selectPoolEvictions<K>(
  entries: Iterable<[K, PoolEvictionEntry]>,
  keep: number,
  now: number,
  freshMs: number,
): K[] {
  const spawned = [...entries].filter(([, entry]) => Boolean(entry.process));

  if (spawned.length <= keep) {
    return [];
  }

  const evictable = spawned
    .filter(([, entry]) => now - (entry.lastActiveAt || 0) > freshMs)
    .sort((a, b) => (a[1].lastActiveAt || 0) - (b[1].lastActiveAt || 0));

  let removable = spawned.length - Math.max(0, keep);
  const evictions: K[] = [];

  for (const [key] of evictable) {
    if (removable <= 0) {
      break;
    }
    evictions.push(key);
    removable -= 1;
  }

  return evictions;
}

/** Evicts stale spawned backends and awaits every selected backend's stop completion. */
export async function evictPoolEntries<K>(
  entries: Iterable<[K, PoolEvictionEntry]>,
  keep: number,
  now: number,
  freshMs: number,
  stopBackend: (key: K) => Promise<void>,
): Promise<K[]> {
  const evictions = selectPoolEvictions(entries, keep, now, freshMs);
  await Promise.all(evictions.map((key) => stopBackend(key)));
  return evictions;
}

export interface PoolStopEntry<TProcess = unknown> {
  readonly process?: TProcess | null;
}

export interface PoolStopperDeps<TProcess = unknown> {
  readonly pool: Map<string, PoolStopEntry<TProcess>>;
  readonly stopChild: (child: TProcess | null | undefined) => void;
  readonly waitForExit: (child: TProcess | null | undefined) => Promise<void>;
  readonly afterStop?: (key: string) => Promise<void>;
}

export interface PoolStopper {
  readonly inFlight: (key: string) => Promise<void> | undefined;
  readonly hasPending: () => boolean;
  readonly stop: (key: string) => Promise<void>;
  readonly stopAll: () => Promise<void>;
}

export function createPoolStopper<TProcess = unknown>(
  deps: PoolStopperDeps<TProcess>,
): PoolStopper {
  const stops = new Map<string, Promise<void>>();

  function stop(key: string): Promise<void> {
    const inFlight = stops.get(key);
    if (inFlight) {
      return inFlight;
    }

    const entry = deps.pool.get(key);
    if (!entry) {
      return Promise.resolve();
    }

    deps.pool.delete(key);

    const stopping = (async () => {
      deps.stopChild(entry.process);
      await deps.waitForExit(entry.process);
      if (deps.afterStop) {
        await deps.afterStop(key);
      }
    })().finally(() => {
      stops.delete(key);
    });

    stops.set(key, stopping);
    return stopping;
  }

  return {
    inFlight: (key) => stops.get(key),
    hasPending: () =>
      stops.size > 0 || [...deps.pool.values()].some((entry) => entry.process != null),
    stop,
    stopAll: async () => {
      const currentStops = [...deps.pool.keys()].map(stop);
      await Promise.all(new Set([...stops.values(), ...currentStops]));
    },
  };
}

export function poolTouchKeys(scope: unknown): string[] {
  const key = String(scope ?? '').trim();
  if (!key) {
    return [];
  }

  const localPrefix = 'conn:local::';
  if (key.startsWith(localPrefix)) {
    const delegatedProfile = key.slice(localPrefix.length);
    if (delegatedProfile) {
      return [key, delegatedProfile];
    }
  }

  return [key];
}

export interface ManagedPoolProcess {
  readonly pid?: number;
  readonly exitCode?: number | null;
  readonly killed?: boolean;
  kill: (signal?: NodeJS.Signals | number) => void;
  once?: (event: 'exit' | 'error', listener: (...args: unknown[]) => void) => unknown;
  removeListener?: (event: 'exit' | 'error', listener: (...args: unknown[]) => void) => unknown;
  waitForExit?: () => Promise<void>;
}

export function stopManagedPoolProcess(proc: ManagedPoolProcess | null | undefined): void {
  if (!proc) return;
  try {
    if (proc.exitCode !== null && proc.exitCode !== undefined) {
      return;
    }
    proc.kill('SIGTERM');
  } catch {
    try {
      proc.kill();
    } catch {
      // Ignore kill errors for already-exited handles.
    }
  }
}

export function waitForManagedPoolProcessExit(
  proc: ManagedPoolProcess | null | undefined,
  graceTimeoutMs = 2000,
): Promise<void> {
  if (!proc) {
    return Promise.resolve();
  }
  if (typeof proc.waitForExit === 'function') {
    return proc.waitForExit();
  }
  if (proc.exitCode !== null && proc.exitCode !== undefined) {
    return Promise.resolve();
  }
  if (typeof proc.once !== 'function') {
    return Promise.resolve();
  }
  const targetProc = proc;
  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(escalateTimer);
      clearTimeout(hardTimer);
      targetProc.removeListener?.('exit', finish);
      targetProc.removeListener?.('error', finish);
      resolve();
    };
    targetProc.once?.('exit', finish);
    targetProc.once?.('error', finish);
    if (targetProc.exitCode !== null && targetProc.exitCode !== undefined) {
      finish();
      return;
    }
    const escalateTimer = setTimeout(() => {
      try {
        targetProc.kill('SIGKILL');
      } catch {
        // Ignore escalation kill failures.
      }
    }, Math.max(100, graceTimeoutMs));
    if (typeof escalateTimer.unref === 'function') escalateTimer.unref();
    const hardTimer = setTimeout(finish, Math.max(500, graceTimeoutMs + 1500));
    if (typeof hardTimer.unref === 'function') hardTimer.unref();
  });
}

export interface ManagedBackendEntry<TProcess = unknown> {
  readonly key: string;
  readonly process: TProcess | null;
  readonly pid?: number;
  readonly profileId?: string;
  readonly kind?: 'local' | 'remote' | 'cloud' | 'ssh';
  readonly url?: string;
  readonly port?: number;
  readonly token?: string;
  readonly descriptor?: Readonly<Record<string, unknown>>;
  spawnPriority: LocalBackendSpawnPriority;
  spawnRequest?: LocalBackendSpawnRequest;
  releaseSlot?: ReleaseLocalBackendSlot;
  lastActiveAt: number;
}

export interface BackendPoolEntryStatus {
  readonly key: string;
  readonly kind: 'local-process' | 'remote-descriptor';
  readonly profileId?: string;
  readonly url?: string;
  readonly pid?: number;
  readonly lastActiveAt: number;
  readonly spawnPriority: LocalBackendSpawnPriority;
}

export interface BackendPoolManagerOptions<TProcess = unknown> {
  readonly initialLimits?: Partial<PoolLimits>;
  readonly keepaliveFreshMs?: number;
  readonly slotWaitTimeoutMs?: number;
  readonly maxQueueSize?: number;
  readonly reaperIntervalMs?: number;
  readonly now?: () => number;
  readonly stopChild?: (child: TProcess | null | undefined) => void;
  readonly waitForExit?: (child: TProcess | null | undefined) => Promise<void>;
  readonly afterStop?: (key: string) => Promise<void>;
  readonly onEntryRemoved?: (key: string, entry: ManagedBackendEntry<TProcess>) => void;
  readonly onLimitsPersist?: (limits: PoolLimits) => void;
  readonly onLog?: (message: string) => void;
}

export interface BackendPoolStatusSnapshot {
  readonly limits: PoolLimits;
  readonly activeSlots: number;
  readonly queuedCount: number;
  readonly spawnedCount: number;
  readonly descriptorCount: number;
  readonly keys: readonly string[];
  readonly entries: readonly BackendPoolEntryStatus[];
}

export interface LocalLeaseAcquisition {
  readonly request: LocalBackendSpawnRequest;
  readonly priority: LocalBackendSpawnPriority;
  readonly releaseAfterExit: (waitForExit: () => Promise<void>) => Promise<void>;
}

/**
 * Authoritative local profile-backend pool manager implementing §7.22 parity:
 * - clamped limits [1..64] backends, [60_000..7d] idleMs
 * - synchronous in-flight lease reservation before first await
 * - foreground/background priority with foreground slot reservation & backoff
 * - bounded queue
 * - keepalive-protected LRU eviction excluding process-less remote descriptors
 * - idle reaping across both local processes and cached descriptors
 */
export class BackendPoolManager<TProcess = unknown> {
  readonly #pool = new Map<string, ManagedBackendEntry<TProcess>>();
  readonly #pendingForegroundSpawns = new Set<string>();
  readonly #coordinator: LocalBackendSpawnCoordinator;
  readonly #backoff = new BackgroundSlotRetryBackoff();
  readonly #stopper: PoolStopper;
  readonly #keepaliveFreshMs: number;
  readonly #slotWaitTimeoutMs: number;
  readonly #reaperIntervalMs: number;
  readonly #now: () => number;
  readonly #onEntryRemoved?: (key: string, entry: ManagedBackendEntry<TProcess>) => void;
  readonly #onLimitsPersist?: (limits: PoolLimits) => void;
  readonly #onLog?: (message: string) => void;
  #limits: PoolLimits;
  #idleReaper: ReturnType<typeof setInterval> | null = null;
  #disposed = false;

  constructor(options: BackendPoolManagerOptions<TProcess> = {}) {
    this.#limits = clampPoolLimits(options.initialLimits ?? {});
    this.#keepaliveFreshMs = options.keepaliveFreshMs ?? POOL_KEEPALIVE_FRESH_MS;
    this.#slotWaitTimeoutMs = options.slotWaitTimeoutMs ?? POOL_SLOT_WAIT_MS;
    this.#reaperIntervalMs = options.reaperIntervalMs ?? DEFAULT_REAPER_INTERVAL_MS;
    this.#now = options.now ?? (() => Date.now());
    this.#onEntryRemoved = options.onEntryRemoved;
    this.#onLimitsPersist = options.onLimitsPersist;
    this.#onLog = options.onLog;

    this.#coordinator = new LocalBackendSpawnCoordinator(this.#limits.maxBackends, {
      maxQueueSize: options.maxQueueSize,
    });

    this.#stopper = createPoolStopper<TProcess>({
      pool: this.#pool,
      stopChild: options.stopChild ?? (() => undefined),
      waitForExit: options.waitForExit ?? (async () => undefined),
      afterStop: async (key) => {
        if (options.afterStop) {
          await options.afterStop(key);
        }
      },
    });
  }

  getLimits(): PoolLimits {
    return { ...this.#limits };
  }

  setLimits(raw: Partial<PoolLimits>): PoolLimits {
    this.#limits = clampPoolLimits(raw, this.#limits);
    this.#onLimitsPersist?.({ ...this.#limits });
    this.#coordinator.setLimit(this.#limits.maxBackends);
    void this.evictLru();
    this.startIdleReaper();
    return { ...this.#limits };
  }

  getEntry(key: string): ManagedBackendEntry<TProcess> | undefined {
    return this.#pool.get(key);
  }

  markPendingForeground(key: string): () => void {
    const existing = this.#pool.get(key);
    if (existing) {
      this.promote(key);
      return () => undefined;
    }
    this.#pendingForegroundSpawns.add(key);
    return () => {
      this.#pendingForegroundSpawns.delete(key);
    };
  }

  takePendingForeground(...keys: string[]): boolean {
    let marked = false;
    for (const key of keys) {
      marked = this.#pendingForegroundSpawns.delete(key) || marked;
    }
    return marked;
  }

  promote(key: string): boolean {
    const entry = this.#pool.get(key);
    if (!entry) return false;
    entry.spawnPriority = 'foreground';
    return entry.spawnRequest?.promote('foreground') ?? false;
  }

  /**
   * Reserve a local backend spawn slot synchronously before any async start work.
   * Respects background backoff and foreground promotion marks.
   */
  requestLocalSlot(
    key: string,
    requestedPriority: LocalBackendSpawnPriority = 'foreground',
    options: { readonly timeoutMs?: number; readonly waitIfFull?: boolean } = {},
  ): LocalBackendSpawnRequest {
    const now = this.#now();
    const promotedToForeground = this.takePendingForeground(...poolTouchKeys(key));
    const priority: LocalBackendSpawnPriority =
      requestedPriority === 'foreground' || promotedToForeground ? 'foreground' : 'background';

    if (priority === 'background' && !this.#backoff.canAttempt(key, now)) {
      return {
        acquired: Promise.reject(new BackgroundSlotRetryDeferredError(key)),
        cancel: () => false,
        promote: () => false,
        queued: false,
      };
    }

    const req = this.#coordinator.request(key, {
      timeoutMs: options.timeoutMs ?? this.#slotWaitTimeoutMs,
      priority,
      waitIfFull: options.waitIfFull,
    });

    const trackedAcquired = req.acquired.then(
      (release) => {
        this.#backoff.clear(key);
        return release;
      },
      (error: unknown) => {
        if (options.waitIfFull !== false && isBackgroundSlotWaitTimeout(error)) {
          this.#backoff.recordFailure(key, this.#now());
        }
        throw error;
      },
    );

    return {
      acquired: trackedAcquired,
      cancel: req.cancel,
      promote: req.promote,
      queued: req.queued,
    };
  }

  async acquireLocalSlot(
    key: string,
    requestedPriority: LocalBackendSpawnPriority = 'foreground',
    options: { readonly timeoutMs?: number; readonly waitIfFull?: boolean } = {},
  ): Promise<ReleaseLocalBackendSlot> {
    return this.requestLocalSlot(key, requestedPriority, options).acquired;
  }

  inFlightStop(key: string): Promise<void> | undefined {
    return this.#stopper.inFlight(key);
  }

  registerSpawnedBackend(
    key: string,
    params: {
      readonly process: TProcess;
      readonly pid?: number;
      readonly profileId?: string;
      readonly kind?: 'local' | 'remote' | 'cloud' | 'ssh';
      readonly url?: string;
      readonly port?: number;
      readonly token?: string;
      readonly spawnPriority?: LocalBackendSpawnPriority;
      readonly spawnRequest?: LocalBackendSpawnRequest;
      readonly releaseSlot?: ReleaseLocalBackendSlot;
      readonly lastActiveAt?: number;
    },
  ): ManagedBackendEntry<TProcess> {
    if (!params.process) {
      throw new TypeError('Spawned local backend must include a non-null process handle.');
    }
    const candidatePid =
      typeof params.process === 'object' && params.process !== null && 'pid' in params.process
        ? (params.process as { readonly pid?: unknown }).pid
        : undefined;
    const inferredPid =
      typeof params.pid === 'number'
        ? params.pid
        : typeof candidatePid === 'number'
          ? candidatePid
          : undefined;
    const entry: ManagedBackendEntry<TProcess> = {
      key,
      process: params.process,
      ...(inferredPid !== undefined ? { pid: inferredPid } : {}),
      ...(params.profileId ? { profileId: params.profileId } : {}),
      kind: params.kind ?? 'local',
      ...(params.url ? { url: params.url } : {}),
      port: params.port,
      token: params.token,
      spawnPriority: params.spawnPriority ?? 'foreground',
      spawnRequest: params.spawnRequest,
      releaseSlot: params.releaseSlot,
      lastActiveAt: params.lastActiveAt ?? this.#now(),
    };
    this.#pool.set(key, entry);
    this.startIdleReaper();
    void this.evictLru();
    return entry;
  }

  /**
   * Cache a process-less remote/cloud connection descriptor.
   * Descriptors never acquire a local spawn slot and never count toward `maxBackends`
   * or trigger LRU eviction of local spawned backends.
   */
  registerRemoteDescriptor(
    key: string,
    descriptor: Readonly<Record<string, unknown>> = {},
    lastActiveAt?: number,
  ): ManagedBackendEntry<TProcess> {
    const profileId =
      typeof descriptor.profileId === 'string' && descriptor.profileId.trim()
        ? descriptor.profileId.trim()
        : undefined;
    const url =
      typeof descriptor.url === 'string' && descriptor.url.trim()
        ? descriptor.url.trim()
        : undefined;
    const kind =
      descriptor.kind === 'remote' || descriptor.kind === 'cloud' || descriptor.kind === 'ssh'
        ? descriptor.kind
        : 'remote';
    const entry: ManagedBackendEntry<TProcess> = {
      key,
      process: null,
      ...(profileId ? { profileId } : {}),
      kind,
      ...(url ? { url } : {}),
      descriptor,
      spawnPriority: 'background',
      lastActiveAt: lastActiveAt ?? this.#now(),
    };
    this.#pool.set(key, entry);
    this.startIdleReaper();
    return entry;
  }

  handleProcessExited(key: string, expectedProcess?: TProcess | null): boolean {
    const entry = this.#pool.get(key);
    if (!entry) {
      return false;
    }
    if (expectedProcess !== undefined && entry.process !== expectedProcess) {
      return false;
    }
    this.#pool.delete(key);
    entry.releaseSlot?.();
    this.#onEntryRemoved?.(key, entry);
    if (this.#pool.size === 0 && this.#idleReaper) {
      clearInterval(this.#idleReaper);
      this.#idleReaper = null;
    }
    return true;
  }

  touch(scope: unknown, now = this.#now()): number {
    let touched = 0;
    for (const key of poolTouchKeys(scope)) {
      const entry = this.#pool.get(key);
      if (entry) {
        entry.lastActiveAt = now;
        touched += 1;
      }
    }
    return touched;
  }

  async evictLru(now = this.#now()): Promise<string[]> {
    return evictPoolEntries(
      this.#pool.entries(),
      Math.max(0, this.#limits.maxBackends),
      now,
      this.#keepaliveFreshMs,
      async (profile) => {
        this.#onLog?.(`Evicting idle profile backend "${profile}" (LRU cap ${this.#limits.maxBackends})`);
        await this.stop(profile);
      },
    );
  }

  async reapIdle(now = this.#now()): Promise<string[]> {
    const reaped: string[] = [];
    for (const [profile, entry] of [...this.#pool.entries()]) {
      if (now - (entry.lastActiveAt || 0) > this.#limits.idleMs) {
        this.#onLog?.(
          `Reaping idle profile backend "${profile}" (idle > ${Math.round(this.#limits.idleMs / 1000)}s)`,
        );
        reaped.push(profile);
        await this.stop(profile);
      }
    }
    if (this.#pool.size === 0 && this.#idleReaper) {
      clearInterval(this.#idleReaper);
      this.#idleReaper = null;
    }
    return reaped;
  }

  startIdleReaper(): void {
    if (this.#disposed || this.#idleReaper) {
      return;
    }
    this.#idleReaper = setInterval(() => {
      void this.reapIdle();
    }, this.#reaperIntervalMs);
    if (typeof this.#idleReaper.unref === 'function') {
      this.#idleReaper.unref();
    }
  }

  async stop(key: string): Promise<void> {
    const entry = this.#pool.get(key);
    await this.#stopper.stop(key);
    entry?.releaseSlot?.();
    if (entry) {
      this.#onEntryRemoved?.(key, entry);
    }
    if (this.#pool.size === 0 && this.#idleReaper) {
      clearInterval(this.#idleReaper);
      this.#idleReaper = null;
    }
  }

  async stopAll(): Promise<void> {
    const entries = [...this.#pool.entries()];
    await this.#stopper.stopAll();
    for (const [key, entry] of entries) {
      entry.releaseSlot?.();
      this.#onEntryRemoved?.(key, entry);
    }
    if (this.#idleReaper) {
      clearInterval(this.#idleReaper);
      this.#idleReaper = null;
    }
  }

  hasPendingStops(): boolean {
    return this.#stopper.hasPending();
  }

  getStatus(): BackendPoolStatusSnapshot {
    let spawnedCount = 0;
    let descriptorCount = 0;
    const entries: BackendPoolEntryStatus[] = [];
    for (const entry of this.#pool.values()) {
      if (entry.process != null) {
        spawnedCount += 1;
      } else {
        descriptorCount += 1;
      }
      entries.push({
        key: entry.key,
        kind: entry.process != null ? 'local-process' : 'remote-descriptor',
        ...(entry.profileId ? { profileId: entry.profileId } : {}),
        ...(entry.url ? { url: entry.url } : {}),
        ...(entry.pid !== undefined ? { pid: entry.pid } : {}),
        lastActiveAt: entry.lastActiveAt,
        spawnPriority: entry.spawnPriority,
      });
    }
    return {
      limits: { ...this.#limits },
      activeSlots: this.#coordinator.activeCount,
      queuedCount: this.#coordinator.queuedCount,
      spawnedCount,
      descriptorCount,
      keys: Array.from(this.#pool.keys()),
      entries,
    };
  }

  async dispose(): Promise<void> {
    this.#disposed = true;
    this.#pendingForegroundSpawns.clear();
    if (this.#idleReaper) {
      clearInterval(this.#idleReaper);
      this.#idleReaper = null;
    }
    await this.stopAll();
  }
}

export function createBackendPoolManager<TProcess = unknown>(
  options: BackendPoolManagerOptions<TProcess> = {},
): BackendPoolManager<TProcess> {
  return new BackendPoolManager<TProcess>(options);
}
