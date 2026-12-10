import { logger } from '../../../logger.js';
export type PluginLifecycleState = 'active' | 'parked' | 'disabled' | 'failed';

export type PluginDisposer = () => void | Promise<void>;

export type PluginEventHandler<T = unknown> = (payload: T) => void | Promise<void>;

export type PluginWaterfallHook =
  | 'agent/pre-step'
  | 'llm/request-headers'
  | 'tools/pre-execute'
  | 'tools/post-execute'
  | (string & {});

export type PluginWaterfallHandler<T = unknown> = (value: T) => T | Promise<T>;
export type PluginBailHandler<TInput = unknown, TResult = unknown> = (
  input: TInput,
) => TResult | undefined | Promise<TResult | undefined>;

export class PluginCapabilityDeniedError extends Error {
  public readonly pluginId: string;
  public readonly requiredCapability: string;

  public constructor(pluginId: string, requiredCapability: string) {
    super(`Plugin "${pluginId}" lacks required capability "${requiredCapability}".`);
    this.name = 'PluginCapabilityDeniedError';
    this.pluginId = pluginId;
    this.requiredCapability = requiredCapability;
  }
}

export interface PluginFiberContext {
  readonly pluginId: string;
  readonly permissions: ReadonlySet<string>;
  /** Registers a cleanup disposer that unwinds automatically in LIFO order on plugin teardown. */
  readonly effect: (disposer: PluginDisposer) => void;
  /** Provides a named service to the kernel; automatically withdrawn on plugin teardown. */
  readonly provide: <T>(serviceKey: string, instance: T) => void;
  /** Looks up an active service from the kernel (requires `service.consume` or declared `inject`). */
  readonly getService: <T>(serviceKey: string) => T | undefined;
  /** Subscribes to a kernel event; automatically unsubscribes on plugin teardown. */
  readonly on: <T = unknown>(eventName: string, handler: PluginEventHandler<T>) => () => void;
  /** Emits an event on the kernel bus (requires `event.emit`). */
  readonly emit: <T = unknown>(eventName: string, payload: T) => void;
  /** Registers an around/transform middleware on a kernel hook (`waterfall` pipeline). */
  readonly interceptWaterfall: <T = unknown>(
    hookName: PluginWaterfallHook,
    handler: PluginWaterfallHandler<T>,
  ) => () => void;
  /** Registers a short-circuiting middleware (`bail`: first non-undefined return wins). */
  readonly interceptBail: <TInput = unknown, TResult = unknown>(
    hookName: PluginWaterfallHook,
    handler: PluginBailHandler<TInput, TResult>,
  ) => () => void;
  /** Forks a child sub-plugin context whose permissions are bounded by this parent and whose lifecycle cascades on parent teardown. */
  readonly extend: (options: {
    readonly id: string;
    readonly permissions?: readonly string[];
    readonly apply: (childCtx: PluginFiberContext) => void | Promise<void>;
  }) => () => void;
}

export interface ZavorthKernelPluginDefinition {
  readonly id: string;
  readonly name?: string;
  readonly version?: string;
  readonly inject?: readonly string[];
  readonly permissions?: readonly string[];
  readonly enabledByDefault?: boolean;
  readonly apply: (ctx: PluginFiberContext) => void | Promise<void>;
}

export interface PluginKernelEntrySnapshot {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly state: PluginLifecycleState;
  readonly inject: readonly string[];
  readonly missingDependencies: readonly string[];
  readonly permissions: readonly string[];
  readonly providedServices: readonly string[];
  readonly effectCount: number;
  readonly lastError: string | null;
}

export interface ZavorthPluginKernelSnapshot {
  readonly totalPlugins: number;
  readonly activeCount: number;
  readonly parkedCount: number;
  readonly disabledCount: number;
  readonly failedCount: number;
  readonly availableServices: readonly string[];
  readonly plugins: readonly PluginKernelEntrySnapshot[];
}

interface InternalPluginRecord {
  definition: ZavorthKernelPluginDefinition;
  state: PluginLifecycleState;
  enabled: boolean;
  disposers: PluginDisposer[];
  providedServices: Set<string>;
  lastError: string | null;
}

/**
 * Agnostic IoC Micro-Kernel with reversible effect fibers, reactive `inject`
 * dependency gating, capability-based permissions, and atomic hot-reload.
 */
export class ZavorthPluginKernel {
  private readonly records = new Map<string, InternalPluginRecord>();
  private readonly services = new Map<string, { readonly providerId: string; readonly instance: unknown }>();
  private readonly listeners = new Map<string, Set<PluginEventHandler>>();
  private readonly waterfalls = new Map<string, Set<PluginWaterfallHandler>>();
  private readonly bails = new Map<string, Set<PluginBailHandler>>();

  public register(definition: ZavorthKernelPluginDefinition): () => void {
    const id = definition.id.trim();
    if (!id) {
      throw new Error('Plugin definition requires a non-empty id.');
    }
    if (this.records.has(id)) {
      this.unregister(id);
    }

    const enabled = definition.enabledByDefault !== false;
    const record: InternalPluginRecord = {
      definition: { ...definition, id },
      state: enabled ? 'parked' : 'disabled',
      enabled,
      disposers: [],
      providedServices: new Set<string>(),
      lastError: null,
    };
    this.records.set(id, record);

    if (enabled) {
      this.tryActivate(record);
    }

    return () => {
      this.unregister(id);
    };
  }

  public enable(pluginId: string): boolean {
    const record = this.records.get(pluginId);
    if (!record) return false;
    if (record.enabled && record.state === 'active') return true;
    record.enabled = true;
    record.lastError = null;
    this.tryActivate(record);
    return true;
  }

  public disable(pluginId: string): boolean {
    const record = this.records.get(pluginId);
    if (!record) return false;
    record.enabled = false;
    this.teardownFiber(record, 'disabled');
    return true;
  }

  public reload(pluginId: string, updatedDefinition?: ZavorthKernelPluginDefinition): boolean {
    const record = this.records.get(pluginId);
    if (!record) return false;
    const wasEnabled = record.enabled;
    this.teardownFiber(record, wasEnabled ? 'parked' : 'disabled');
    if (updatedDefinition) {
      record.definition = { ...updatedDefinition, id: pluginId };
    }
    record.lastError = null;
    if (wasEnabled) {
      this.tryActivate(record);
    }
    return true;
  }

  public unregister(pluginId: string): boolean {
    const record = this.records.get(pluginId);
    if (!record) return false;
    this.teardownFiber(record, 'disabled');
    this.records.delete(pluginId);
    return true;
  }

  public getService<T>(serviceKey: string): T | undefined {
    return this.services.get(serviceKey)?.instance as T | undefined;
  }

  public getPluginState(pluginId: string): PluginLifecycleState | null {
    return this.records.get(pluginId)?.state ?? null;
  }

  public emit<T = unknown>(eventName: string, payload: T): void {
    const bucket = this.listeners.get(eventName);
    if (!bucket) return;
    for (const handler of Array.from(bucket)) {
      try {
        void Promise.resolve(handler(payload)).catch(() => {
          // Isolate listener errors so sibling plugins keep running.
        });
      } catch (error) { logger.debug('Isolate synchronous listener errors.', error); }
    }
  }

  /**
   * Executes registered `waterfall` middleware handlers sequentially, threading
   * the transformed value from one plugin to the next.
   */
  public async runWaterfall<T>(hookName: PluginWaterfallHook, initialValue: T): Promise<T> {
    const bucket = this.waterfalls.get(hookName);
    if (!bucket || bucket.size === 0) return initialValue;
    let current = initialValue;
    for (const handler of Array.from(bucket)) {
      current = (await handler(current)) as T;
    }
    return current;
  }

  /**
   * Executes registered `bail` middleware handlers in order and returns the
   * first non-undefined result.
   */
  public async runBail<TInput, TResult>(
    hookName: PluginWaterfallHook,
    input: TInput,
  ): Promise<TResult | undefined> {
    const bucket = this.bails.get(hookName);
    if (!bucket || bucket.size === 0) return undefined;
    for (const handler of Array.from(bucket)) {
      const res = (await handler(input)) as TResult | undefined;
      if (res !== undefined) return res;
    }
    return undefined;
  }

  public snapshot(): ZavorthPluginKernelSnapshot {
    const plugins: PluginKernelEntrySnapshot[] = [];
    let activeCount = 0;
    let parkedCount = 0;
    let disabledCount = 0;
    let failedCount = 0;

    for (const record of this.records.values()) {
      if (record.state === 'active') activeCount += 1;
      else if (record.state === 'parked') parkedCount += 1;
      else if (record.state === 'disabled') disabledCount += 1;
      else if (record.state === 'failed') failedCount += 1;

      const inject = record.definition.inject ?? [];
      const missingDependencies = inject.filter((key) => !this.services.has(key));

      plugins.push({
        id: record.definition.id,
        name: record.definition.name || record.definition.id,
        version: record.definition.version || '1.0.0',
        state: record.state,
        inject,
        missingDependencies,
        permissions: record.definition.permissions ?? [],
        providedServices: Array.from(record.providedServices),
        effectCount: record.disposers.length,
        lastError: record.lastError,
      });
    }

    return {
      totalPlugins: plugins.length,
      activeCount,
      parkedCount,
      disabledCount,
      failedCount,
      availableServices: Array.from(this.services.keys()).sort(),
      plugins,
    };
  }

  public reset(): void {
    for (const id of Array.from(this.records.keys())) {
      this.unregister(id);
    }
    this.services.clear();
    this.listeners.clear();
  }

  private tryActivate(record: InternalPluginRecord): void {
    if (!record.enabled || record.state === 'active') return;
    const inject = record.definition.inject ?? [];
    const missing = inject.filter((key) => !this.services.has(key));
    if (missing.length > 0) {
      record.state = 'parked';
      return;
    }

    const permissionSet = new Set<string>(record.definition.permissions ?? []);
    const injectSet = new Set<string>(inject);
    const hasPermission = (cap: string): boolean =>
      permissionSet.has('*') || permissionSet.has(cap);

    const ctx: PluginFiberContext = {
      pluginId: record.definition.id,
      permissions: permissionSet,
      effect: (disposer: PluginDisposer) => {
        record.disposers.push(disposer);
      },
      provide: <T,>(serviceKey: string, instance: T) => {
        if (!hasPermission('service.provide')) {
          throw new PluginCapabilityDeniedError(record.definition.id, 'service.provide');
        }
        this.services.set(serviceKey, { providerId: record.definition.id, instance });
        record.providedServices.add(serviceKey);
        record.disposers.push(() => {
          const current = this.services.get(serviceKey);
          if (current?.providerId === record.definition.id) {
            this.services.delete(serviceKey);
          }
          record.providedServices.delete(serviceKey);
        });
      },
      getService: <T,>(serviceKey: string): T | undefined => {
        if (!injectSet.has(serviceKey) && !hasPermission('service.consume')) {
          throw new PluginCapabilityDeniedError(record.definition.id, 'service.consume');
        }
        return this.services.get(serviceKey)?.instance as T | undefined;
      },
      on: <T = unknown,>(eventName: string, handler: PluginEventHandler<T>) => {
        let bucket = this.listeners.get(eventName);
        if (!bucket) {
          bucket = new Set<PluginEventHandler>();
          this.listeners.set(eventName, bucket);
        }
        const typedHandler = handler as PluginEventHandler;
        bucket.add(typedHandler);
        const unsubscribe = () => {
          bucket?.delete(typedHandler);
          if (bucket && bucket.size === 0) {
            this.listeners.delete(eventName);
          }
        };
        record.disposers.push(unsubscribe);
        return unsubscribe;
      },
      emit: <T = unknown,>(eventName: string, payload: T) => {
        if (!hasPermission('event.emit')) {
          throw new PluginCapabilityDeniedError(record.definition.id, 'event.emit');
        }
        this.emit(eventName, payload);
      },
      interceptWaterfall: <T = unknown,>(
        hookName: PluginWaterfallHook,
        handler: PluginWaterfallHandler<T>,
      ) => {
        let bucket = this.waterfalls.get(hookName);
        if (!bucket) {
          bucket = new Set<PluginWaterfallHandler>();
          this.waterfalls.set(hookName, bucket);
        }
        const typedHandler = handler as PluginWaterfallHandler;
        bucket.add(typedHandler);
        const dispose = () => {
          bucket?.delete(typedHandler);
          if (bucket && bucket.size === 0) {
            this.waterfalls.delete(hookName);
          }
        };
        record.disposers.push(dispose);
        return dispose;
      },
      interceptBail: <TInput = unknown, TResult = unknown>(
        hookName: PluginWaterfallHook,
        handler: PluginBailHandler<TInput, TResult>,
      ) => {
        let bucket = this.bails.get(hookName);
        if (!bucket) {
          bucket = new Set<PluginBailHandler>();
          this.bails.set(hookName, bucket);
        }
        const typedHandler = handler as PluginBailHandler;
        bucket.add(typedHandler);
        const dispose = () => {
          bucket?.delete(typedHandler);
          if (bucket && bucket.size === 0) {
            this.bails.delete(hookName);
          }
        };
        record.disposers.push(dispose);
        return dispose;
      },
      extend: (childOptions) => {
        const childId = `${record.definition.id}:${childOptions.id}`;
        const requested = childOptions.permissions ?? Array.from(permissionSet);
        const boundedPermissions = permissionSet.has('*')
          ? [...requested]
          : requested.filter((cap) => permissionSet.has(cap));
        const disposeChild = this.register({
          id: childId,
          name: childId,
          version: record.definition.version,
          permissions: boundedPermissions,
          apply: childOptions.apply,
        });
        record.disposers.push(disposeChild);
        return disposeChild;
      },
    };

    try {
      record.state = 'active';
      record.lastError = null;
      const result = record.definition.apply(ctx);
      if (result && typeof (result as Promise<void>).then === 'function') {
        void (result as Promise<void>)
          .then(() => {
            if (record.state === 'active' && record.providedServices.size > 0) {
              this.reconcileParkedPlugins();
            }
          })
          .catch((err: unknown) => {
            record.lastError = err instanceof Error ? err.message : String(err);
            this.teardownFiber(record, 'failed');
          });
      }
      // Wake any parked plugins whose dependencies are now satisfied
      if (record.providedServices.size > 0) {
        this.reconcileParkedPlugins();
      }
    } catch (err: unknown) {
      record.lastError = err instanceof Error ? err.message : String(err);
      this.teardownFiber(record, 'failed');
    }
  }

  private teardownFiber(record: InternalPluginRecord, nextState: PluginLifecycleState): void {
    const withdrawnServices = Array.from(record.providedServices);
    const disposers = record.disposers.splice(0, record.disposers.length);

    // Unwind effects in reverse LIFO order
    for (let idx = disposers.length - 1; idx >= 0; idx -= 1) {
      try {
        void Promise.resolve(disposers[idx]!()).catch(() => {
          // Ignore async disposer errors during teardown.
        });
      } catch (error) { logger.debug('Ignore synchronous disposer errors during teardown.', error); }
    }

    for (const serviceKey of withdrawnServices) {
      if (this.services.get(serviceKey)?.providerId === record.definition.id) {
        this.services.delete(serviceKey);
      }
    }
    record.providedServices.clear();
    record.state = nextState;

    // Cascade-park any active plugins that depended on withdrawn services
    if (withdrawnServices.length > 0) {
      const withdrawnSet = new Set(withdrawnServices);
      for (const candidate of this.records.values()) {
        if (candidate === record || candidate.state !== 'active') continue;
        const deps = candidate.definition.inject ?? [];
        if (deps.some((dep) => withdrawnSet.has(dep))) {
          this.teardownFiber(candidate, 'parked');
        }
      }
    }
  }

  private reconcileParkedPlugins(): void {
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (const record of this.records.values()) {
        if (record.enabled && record.state === 'parked') {
          const inject = record.definition.inject ?? [];
          if (inject.every((dep) => this.services.has(dep))) {
            this.tryActivate(record);
            if (this.records.get(record.definition.id)?.state === 'active') {
              progressed = true;
            }
          }
        }
      }
    }
  }
}

const GLOBAL_SHARED_KERNEL_SYMBOL = Symbol.for('zavorth.ecosystem.sharedPluginKernel');

type GlobalWithSharedKernel = typeof globalThis & {
  [GLOBAL_SHARED_KERNEL_SYMBOL]?: ZavorthPluginKernel;
};

export function getSharedZavorthPluginKernel(): ZavorthPluginKernel {
  const host = globalThis as GlobalWithSharedKernel;
  if (!host[GLOBAL_SHARED_KERNEL_SYMBOL]) {
    host[GLOBAL_SHARED_KERNEL_SYMBOL] = new ZavorthPluginKernel();
  }
  return host[GLOBAL_SHARED_KERNEL_SYMBOL];
}
