import { atom } from 'nanostores';
import { rendererLogger } from '../logging/rendererLogger.js';

export type DesktopPluginState = 'active' | 'parked' | 'disabled' | 'failed';

export type DesktopPluginEventHandler<T = unknown> = (payload: T) => void;

export class DesktopPluginCapabilityError extends Error {
  public readonly pluginId: string;
  public readonly capability: string;

  public constructor(pluginId: string, capability: string) {
    super(`Desktop plugin "${pluginId}" lacks required capability "${capability}".`);
    this.name = 'DesktopPluginCapabilityError';
    this.pluginId = pluginId;
    this.capability = capability;
  }
}

export interface DesktopPluginFiberContext {
  readonly pluginId: string;
  readonly permissions: ReadonlySet<string>;
  /** Registers a cleanup disposer invoked in LIFO order on plugin teardown. */
  readonly effect: (disposer: () => void) => void;
  /** Provides a named service to sibling desktop plugins; withdrawn on teardown. */
  readonly provide: <T>(serviceKey: string, instance: T) => void;
  /** Looks up an active service registered on the kernel. */
  readonly getService: <T>(serviceKey: string) => T | undefined;
  /** Subscribes to a kernel event; automatically unsubscribed on teardown. */
  readonly on: <T = unknown>(eventName: string, handler: DesktopPluginEventHandler<T>) => () => void;
  /** Emits an event across the kernel bus. */
  readonly emit: <T = unknown>(eventName: string, payload: T) => void;
  /** Forks a child plugin fiber bounded by the parent's permissions. */
  readonly extend: (options: {
    readonly id: string;
    readonly permissions?: readonly string[];
    readonly apply: (childCtx: DesktopPluginFiberContext) => void;
  }) => () => void;
}

export interface DesktopKernelPluginDefinition {
  readonly id: string;
  readonly name: string;
  readonly version?: string;
  readonly description?: string;
  readonly inject?: readonly string[];
  readonly permissions?: readonly string[];
  readonly enabledByDefault?: boolean;
  readonly apply: (ctx: DesktopPluginFiberContext) => void;
}

export interface DesktopPluginEntrySnapshot {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly state: DesktopPluginState;
  readonly inject: readonly string[];
  readonly missingDependencies: readonly string[];
  readonly providedServices: readonly string[];
  readonly effectCount: number;
  readonly lastError: string | null;
}

interface InternalDesktopRecord {
  definition: DesktopKernelPluginDefinition;
  state: DesktopPluginState;
  enabled: boolean;
  disposers: Array<() => void>;
  providedServices: Set<string>;
  lastError: string | null;
}

export const $desktopPluginKernelSnapshots = atom<readonly DesktopPluginEntrySnapshot[]>([]);
export const $desktopPluginKernelServices = atom<readonly string[]>([]);

const DEFAULT_INTERNAL_PERMISSIONS: readonly string[] = [
  'service.provide',
  'service.consume',
  'event.emit',
];

/**
 * Per-plugin reversible Cordis-style IoC fiber kernel for the Desktop renderer.
 * Supports isolated enable/disable/hot-reload, typed service injection/parking,
 * cascading child fibers, and scoped event subscriptions.
 */
export class DesktopPluginKernel {
  private readonly records = new Map<string, InternalDesktopRecord>();
  private readonly services = new Map<string, { readonly providerId: string; readonly instance: unknown }>();
  private readonly listeners = new Map<string, Set<DesktopPluginEventHandler>>();

  public register(definition: DesktopKernelPluginDefinition): () => void {
    const id = definition.id.trim();
    if (!id) {
      throw new Error('Desktop plugin requires a non-empty id.');
    }
    if (this.records.has(id)) {
      this.unregister(id);
    }

    const enabled = definition.enabledByDefault !== false;
    const record: InternalDesktopRecord = {
      definition: { ...definition, id },
      state: enabled ? 'parked' : 'disabled',
      enabled,
      disposers: [],
      providedServices: new Set<string>(),
      lastError: null,
    };
    this.records.set(id, record);

    if (enabled) {
      this.activate(record);
    } else {
      this.publishSnapshots();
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
    this.activate(record);
    return true;
  }

  public disable(pluginId: string): boolean {
    const record = this.records.get(pluginId);
    if (!record) return false;
    record.enabled = false;
    this.teardown(record, 'disabled');
    this.publishSnapshots();
    return true;
  }

  public reload(pluginId: string, updated?: DesktopKernelPluginDefinition): boolean {
    const record = this.records.get(pluginId);
    if (!record) return false;
    const wasEnabled = record.enabled;
    this.teardown(record, wasEnabled ? 'parked' : 'disabled');
    if (updated) {
      record.definition = { ...updated, id: pluginId };
    }
    record.lastError = null;
    if (wasEnabled) {
      this.activate(record);
    } else {
      this.publishSnapshots();
    }
    return true;
  }

  public unregister(pluginId: string): boolean {
    const record = this.records.get(pluginId);
    if (!record) return false;
    this.teardown(record, 'disabled');
    this.records.delete(pluginId);
    this.publishSnapshots();
    return true;
  }

  public getService<T>(serviceKey: string): T | undefined {
    return this.services.get(serviceKey)?.instance as T | undefined;
  }

  public emit<T = unknown>(eventName: string, payload: T): void {
    const bucket = this.listeners.get(eventName);
    if (!bucket) return;
    for (const handler of Array.from(bucket)) {
      try {
        handler(payload);
      } catch (error) { rendererLogger.debug('Isolate listener failures from sibling plugins.', error); }
    }
  }

  public snapshot(): readonly DesktopPluginEntrySnapshot[] {
    return Array.from(this.records.values()).map((rec) => {
      const inject = rec.definition.inject ?? [];
      return {
        id: rec.definition.id,
        name: rec.definition.name,
        version: rec.definition.version || '1.0.0',
        description: rec.definition.description || '',
        state: rec.state,
        inject,
        missingDependencies: inject.filter((dep) => !this.services.has(dep)),
        providedServices: Array.from(rec.providedServices),
        effectCount: rec.disposers.length,
        lastError: rec.lastError,
      };
    });
  }

  public reset(): void {
    for (const id of Array.from(this.records.keys())) {
      this.unregister(id);
    }
    this.services.clear();
    this.listeners.clear();
    this.publishSnapshots();
  }

  private activate(record: InternalDesktopRecord): void {
    if (!record.enabled || record.state === 'active') return;
    const inject = record.definition.inject ?? [];
    const missing = inject.filter((key) => !this.services.has(key));
    if (missing.length > 0) {
      record.state = 'parked';
      this.publishSnapshots();
      return;
    }

    const permissionList = record.definition.permissions ?? DEFAULT_INTERNAL_PERMISSIONS;
    const permissionSet = new Set<string>(permissionList);
    const injectSet = new Set<string>(inject);
    const hasPermission = (cap: string): boolean =>
      permissionSet.has('*') || permissionSet.has(cap);

    const ctx: DesktopPluginFiberContext = {
      pluginId: record.definition.id,
      permissions: permissionSet,
      effect: (disposer: () => void) => {
        record.disposers.push(disposer);
      },
      provide: <T,>(serviceKey: string, instance: T) => {
        if (!hasPermission('service.provide')) {
          throw new DesktopPluginCapabilityError(record.definition.id, 'service.provide');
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
          throw new DesktopPluginCapabilityError(record.definition.id, 'service.consume');
        }
        return this.services.get(serviceKey)?.instance as T | undefined;
      },
      on: <T = unknown,>(eventName: string, handler: DesktopPluginEventHandler<T>) => {
        let bucket = this.listeners.get(eventName);
        if (!bucket) {
          bucket = new Set<DesktopPluginEventHandler>();
          this.listeners.set(eventName, bucket);
        }
        const typedHandler = handler as DesktopPluginEventHandler;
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
          throw new DesktopPluginCapabilityError(record.definition.id, 'event.emit');
        }
        this.emit(eventName, payload);
      },
      extend: (childOptions) => {
        const childId = `${record.definition.id}:${childOptions.id}`;
        const requested = childOptions.permissions ?? Array.from(permissionSet);
        const bounded = permissionSet.has('*')
          ? [...requested]
          : requested.filter((cap) => permissionSet.has(cap));
        const disposeChild = this.register({
          id: childId,
          name: childId,
          version: record.definition.version,
          permissions: bounded,
          apply: childOptions.apply,
        });
        record.disposers.push(disposeChild);
        return disposeChild;
      },
    };

    try {
      record.state = 'active';
      record.lastError = null;
      record.definition.apply(ctx);
      if (record.providedServices.size > 0) {
        this.reconcileParkedPlugins();
      }
    } catch (err: unknown) {
      record.lastError = err instanceof Error ? err.message : String(err);
      this.teardown(record, 'failed');
    }
    this.publishSnapshots();
  }

  private teardown(record: InternalDesktopRecord, nextState: DesktopPluginState): void {
    const withdrawnServices = Array.from(record.providedServices);
    const disposers = record.disposers.splice(0, record.disposers.length);
    for (let idx = disposers.length - 1; idx >= 0; idx -= 1) {
      try {
        disposers[idx]!();
      } catch (error) { rendererLogger.debug('Ignore individual teardown errors so remaining effects unwind.', error); }
    }
    record.providedServices.clear();
    record.state = nextState;

    if (withdrawnServices.length > 0) {
      const withdrawnSet = new Set(withdrawnServices);
      for (const candidate of this.records.values()) {
        if (candidate === record || candidate.state !== 'active') continue;
        const deps = candidate.definition.inject ?? [];
        if (deps.some((dep) => withdrawnSet.has(dep))) {
          this.teardown(candidate, 'parked');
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
            this.activate(record);
            if (this.records.get(record.definition.id)?.state === 'active') {
              progressed = true;
            }
          }
        }
      }
    }
  }

  private publishSnapshots(): void {
    $desktopPluginKernelSnapshots.set(this.snapshot());
    $desktopPluginKernelServices.set(Array.from(this.services.keys()).sort());
  }
}

export const desktopPluginKernel = new DesktopPluginKernel();
