import { atom } from 'nanostores';
import type { RightRailTab } from '@/presentation/zones/workspace/DevPreviewPane';

export interface WorkspaceLayoutState {
  readonly isRightPaneOpen: boolean;
  readonly rightPanelTab: RightRailTab;
  readonly rightPaneWidth: number;
}

const STORAGE_KEY = 'zavorth:workspace:layout';

export const MIN_PANE_WIDTH = 360;
export const MAX_PANE_WIDTH = 920;

const VALID_TABS: readonly RightRailTab[] = [
  'terminal',
  'files',
  'browser',
  'changes',
  'session',
  'studio',
  'widget',
];

const DEFAULT_STATE: WorkspaceLayoutState = {
  isRightPaneOpen: false,
  rightPanelTab: 'terminal',
  rightPaneWidth: 520,
};

function clampWidth(width: unknown): number {
  const numeric = typeof width === 'number' ? width : Number(width);
  if (!Number.isFinite(numeric)) return DEFAULT_STATE.rightPaneWidth;
  return Math.min(Math.max(numeric, MIN_PANE_WIDTH), MAX_PANE_WIDTH);
}

function validateTab(tab: unknown): RightRailTab {
  if (typeof tab === 'string' && (VALID_TABS as readonly string[]).includes(tab)) {
    return tab as RightRailTab;
  }
  return DEFAULT_STATE.rightPanelTab;
}

export function loadWorkspaceLayout(): WorkspaceLayoutState {
  if (typeof localStorage === 'undefined') {
    return DEFAULT_STATE;
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;

    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return DEFAULT_STATE;

    const data = parsed as Record<string, unknown>;

    return {
      isRightPaneOpen: Boolean(data['isRightPaneOpen'] ?? DEFAULT_STATE.isRightPaneOpen),
      rightPanelTab: validateTab(data['rightPanelTab']),
      rightPaneWidth: clampWidth(data['rightPaneWidth']),
    };
  } catch {
    return DEFAULT_STATE;
  }
}

export function saveWorkspaceLayout(state: Partial<WorkspaceLayoutState>): void {
  if (typeof localStorage === 'undefined') return;

  try {
    const current = loadWorkspaceLayout();
    const next: WorkspaceLayoutState = {
      isRightPaneOpen: state.isRightPaneOpen ?? current.isRightPaneOpen,
      rightPanelTab: state.rightPanelTab !== undefined ? validateTab(state.rightPanelTab) : current.rightPanelTab,
      rightPaneWidth: state.rightPaneWidth !== undefined ? clampWidth(state.rightPaneWidth) : current.rightPaneWidth,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Silently ignore quota or serialization errors — layout persistence is best-effort.
  }
}

/**
 * Reactive layout store synchronizing layout state across components and command palette.
 */
export const $workspaceLayout = atom<WorkspaceLayoutState>(loadWorkspaceLayout());

export function toggleRightPane(): void {
  const current = $workspaceLayout.get();
  const nextOpen = !current.isRightPaneOpen;
  const updated: WorkspaceLayoutState = { ...current, isRightPaneOpen: nextOpen };
  $workspaceLayout.set(updated);
  saveWorkspaceLayout(updated);
}

export function openRightPaneTab(tab: RightRailTab): void {
  const current = $workspaceLayout.get();
  const validatedTab = validateTab(tab);
  const updated: WorkspaceLayoutState = {
    ...current,
    rightPanelTab: validatedTab,
    isRightPaneOpen: true,
  };
  $workspaceLayout.set(updated);
  saveWorkspaceLayout(updated);
}

export function closeRightPane(): void {
  const current = $workspaceLayout.get();
  const updated: WorkspaceLayoutState = { ...current, isRightPaneOpen: false };
  $workspaceLayout.set(updated);
  saveWorkspaceLayout(updated);
}

export function setRightPaneWidthAction(width: number): void {
  const current = $workspaceLayout.get();
  const clamped = clampWidth(width);
  const updated: WorkspaceLayoutState = { ...current, rightPaneWidth: clamped };
  $workspaceLayout.set(updated);
  saveWorkspaceLayout(updated);
}
