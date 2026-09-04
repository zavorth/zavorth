import type { StoragePort, ViewportPort } from '../../shell/ports.js';
import {
  DOCK_PANEL_IDS,
  DEFAULT_DOCK_LAYOUT_POLICY,
  type DockLayoutPolicy,
  type DockLayoutSnapshot,
  type DockPanelId,
  type DockPanelState,
  type DockPlacement,
} from './dock-layout.types.js';

const STORE_VERSION = 1;

type StoredPanel = {
  readonly open?: boolean;
  readonly placement?: DockPlacement;
  readonly sizePx?: number | null;
};

type StoredLayout = {
  readonly version?: number;
  readonly panels?: Partial<Record<DockPanelId, StoredPanel>>;
};

function defaultPanelState(id: DockPanelId): DockPanelState {
  return { id, open: id === 'chat', placement: id === 'chat' ? 'main' : 'bottom', sizePx: null };
}

function sanitizePlacement(value: unknown, fallback: DockPlacement): DockPlacement {
  return value === 'bottom' || value === 'left' || value === 'right' || value === 'main' ? value : fallback;
}

export class DockLayoutStore {
  private readonly storage: StoragePort;
  private readonly viewport: ViewportPort;
  private readonly policy: DockLayoutPolicy;
  private snapshot: DockLayoutSnapshot;
  private readonly listeners = new Set<(snapshot: DockLayoutSnapshot) => void>();

  public constructor(storage: StoragePort, viewport: ViewportPort, policy: DockLayoutPolicy = DEFAULT_DOCK_LAYOUT_POLICY) {
    this.storage = storage;
    this.viewport = viewport;
    this.policy = policy;
    this.snapshot = { panels: this.defaults(), suppressed: false, version: STORE_VERSION };
  }

  public load(): DockLayoutSnapshot {
    const raw = this.storage.load(this.policy.storageKey);
    if (!raw) return this.snapshot;
    try {
      const parsed = JSON.parse(raw) as StoredLayout;
      if (parsed.version !== STORE_VERSION || !parsed.panels) return this.snapshot;
      const panels = this.defaults();
      for (const id of DOCK_PANEL_IDS) {
        const stored = parsed.panels[id];
        if (!stored) continue;
        const base = panels[id];
        panels[id] = {
          id,
          open: typeof stored.open === 'boolean' ? stored.open : base.open,
          placement: sanitizePlacement(stored.placement, base.placement),
          sizePx: this.clampSize(typeof stored.sizePx === 'number' ? stored.sizePx : null),
        };
      }
      this.snapshot = { panels, suppressed: false, version: STORE_VERSION };
    } catch {
      return this.snapshot;
    }
    return this.snapshot;
  }

  public read(): DockLayoutSnapshot {
    return this.snapshot;
  }

  public setOpen(id: DockPanelId, open: boolean): DockLayoutSnapshot {
    return this.update(id, { open });
  }

  public setPlacement(id: DockPanelId, placement: DockPlacement): DockLayoutSnapshot {
    return this.update(id, { placement });
  }

  public setSizePx(id: DockPanelId, sizePx: number | null): DockLayoutSnapshot {
    return this.update(id, { sizePx: this.clampSize(sizePx) });
  }

  public setSuppressed(suppressed: boolean): DockLayoutSnapshot {
    if (this.snapshot.suppressed === suppressed) return this.snapshot;
    this.snapshot = { ...this.snapshot, suppressed };
    this.emit();
    return this.snapshot;
  }

  public subscribe(listener: (snapshot: DockLayoutSnapshot) => void): () => void {
    this.listeners.add(listener);
    return (): void => {
      this.listeners.delete(listener);
    };
  }

  private defaults(): Record<DockPanelId, DockPanelState> {
    return {
      chat: defaultPanelState('chat'),
      'live-diff': defaultPanelState('live-diff'),
      terminal: defaultPanelState('terminal'),
      workspace: defaultPanelState('workspace'),
      telemetry: defaultPanelState('telemetry'),
    };
  }

  private update(id: DockPanelId, patch: Partial<DockPanelState>): DockLayoutSnapshot {
    const current = this.snapshot.panels[id];
    const next: DockPanelState = {
      id,
      open: patch.open ?? current.open,
      placement: patch.placement ?? current.placement,
      sizePx: patch.sizePx !== undefined ? patch.sizePx : current.sizePx,
    };
    this.snapshot = { ...this.snapshot, panels: { ...this.snapshot.panels, [id]: next } };
    this.persist();
    this.emit();
    return this.snapshot;
  }

  private clampSize(sizePx: number | null): number | null {
    if (sizePx === null || sizePx === undefined) return null;
    if (!Number.isFinite(sizePx) || sizePx <= 0) return null;
    const viewportMax = Math.max(
      this.viewport.innerWidth(),
      this.viewport.innerHeight(),
    ) * this.policy.maxViewportFraction;
    return Math.min(sizePx, Math.floor(viewportMax));
  }

  private persist(): void {
    const stored: StoredLayout = {
      version: STORE_VERSION,
      panels: Object.fromEntries(
        DOCK_PANEL_IDS.map((id) => {
          const panel = this.snapshot.panels[id];
          return [id, { open: panel.open, placement: panel.placement, sizePx: panel.sizePx }];
        }),
      ) as StoredLayout['panels'],
    };
    try {
      this.storage.save(this.policy.storageKey, JSON.stringify(stored));
    } catch {
      return;
    }
  }

  private emit(): void {
    for (const listener of Array.from(this.listeners)) {
      try {
        listener(this.snapshot);
      } catch {
        continue;
      }
    }
  }
}
