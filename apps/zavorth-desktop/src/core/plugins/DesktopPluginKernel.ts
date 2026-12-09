import { atom } from 'nanostores';

export type DesktopPluginState = 'active' | 'disabled' | 'failed';

export interface DesktopPluginFiberContext {
  readonly pluginId: string;
  readonly effect: (disposer: () => void) => void;
}

export interface DesktopKernelPluginDefinition {
  readonly id: string;
  readonly name: string;
  readonly version?: string;
  readonly description?: string;
  readonly enabledByDefault?: boolean;
  readonly apply: (ctx: DesktopPluginFiberContext) => void;
}

export interface DesktopPluginEntrySnapshot {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly state: DesktopPluginState;
  readonly effectCount: number;
  readonly lastError: string | null;
}

interface InternalDesktopRecord {
  definition: DesktopKernelPluginDefinition;
  state: DesktopPluginState;
  enabled: boolean;
  disposers: Array<() => void>;
  lastError: string | null;
}

export const $desktopPluginKernelSnapshots = atom<readonly DesktopPluginEntrySnapshot[]>([]);

/**
 * Per-plugin reversible fiber kernel for the Desktop renderer.
 * Allows enabling, disabling, and hot-reloading individual UI plugins without
 * tearing down healthy sibling plugins.
 */
export class DesktopPluginKernel {
  private readonly records = new Map<string, InternalDesktopRecord>();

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
      state: enabled ? 'active' : 'disabled',
      enabled,
      disposers: [],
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
    this.teardown(record, 'disabled');
    if (updated) {
      record.definition = { ...updated, id: pluginId };
    }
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

  public snapshot(): readonly DesktopPluginEntrySnapshot[] {
    return Array.from(this.records.values()).map((rec) => ({
      id: rec.definition.id,
      name: rec.definition.name,
      version: rec.definition.version || '1.0.0',
      description: rec.definition.description || '',
      state: rec.state,
      effectCount: rec.disposers.length,
      lastError: rec.lastError,
    }));
  }

  public reset(): void {
    for (const id of Array.from(this.records.keys())) {
      this.unregister(id);
    }
  }

  private activate(record: InternalDesktopRecord): void {
    this.teardown(record, 'disabled');
    const ctx: DesktopPluginFiberContext = {
      pluginId: record.definition.id,
      effect: (disposer: () => void) => {
        record.disposers.push(disposer);
      },
    };
    try {
      record.state = 'active';
      record.lastError = null;
      record.definition.apply(ctx);
    } catch (err: unknown) {
      record.lastError = err instanceof Error ? err.message : String(err);
      this.teardown(record, 'failed');
    }
    this.publishSnapshots();
  }

  private teardown(record: InternalDesktopRecord, nextState: DesktopPluginState): void {
    const disposers = record.disposers.splice(0, record.disposers.length);
    for (let idx = disposers.length - 1; idx >= 0; idx -= 1) {
      try {
        disposers[idx]!();
      } catch {
        // Ignore individual teardown errors so remaining effects unwind.
      }
    }
    record.state = nextState;
  }

  private publishSnapshots(): void {
    $desktopPluginKernelSnapshots.set(this.snapshot());
  }
}

export const desktopPluginKernel = new DesktopPluginKernel();
