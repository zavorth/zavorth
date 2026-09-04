export type DockPlacement = 'bottom' | 'left' | 'right' | 'main';

export type DockPanelId = 'chat' | 'live-diff' | 'terminal' | 'workspace' | 'telemetry';

export interface DockPanelState {
  readonly id: DockPanelId;
  readonly open: boolean;
  readonly placement: DockPlacement;
  readonly sizePx: number | null;
}

export interface DockLayoutSnapshot {
  readonly panels: Readonly<Record<DockPanelId, DockPanelState>>;
  readonly suppressed: boolean;
  readonly version: number;
}

export interface DockLayoutPolicy {
  readonly namespace: string;
  readonly storageKey: string;
  readonly maxViewportFraction: number;
  readonly defaultSizePx: number;
}

export const DEFAULT_DOCK_LAYOUT_POLICY: DockLayoutPolicy = {
  namespace: 'zv',
  storageKey: 'zv.dock-layout.v1',
  maxViewportFraction: 0.8,
  defaultSizePx: 320,
};

export const DOCK_PANEL_IDS: ReadonlyArray<DockPanelId> = ['chat', 'live-diff', 'terminal', 'workspace', 'telemetry'];
