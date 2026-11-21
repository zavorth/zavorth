import { atom } from 'nanostores';
import type { RightRailTab } from '@/presentation/zones/workspace/DevPreviewPane';

export interface WorkspaceLayoutState {
  readonly isRightPaneOpen: boolean;
  readonly rightPanelTab: RightRailTab;
  readonly rightPaneWidth: number;
  readonly leftSidebarWidth: number;
  readonly filesTreeWidth: number;
  readonly splitRatio: number;
}

const STORAGE_KEY = 'zavorth:workspace:layout';

export const MIN_PANE_WIDTH = 360;
export const MAX_PANE_WIDTH = 920;

export const MIN_SIDEBAR_WIDTH = 200;
export const MAX_SIDEBAR_WIDTH = 400;

export const MIN_FILES_TREE_WIDTH = 135;
export const MAX_FILES_TREE_WIDTH = 320;

export const MIN_SPLIT_RATIO = 0.28;
export const MAX_SPLIT_RATIO = 0.72;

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
  leftSidebarWidth: 256,
  filesTreeWidth: 185,
  splitRatio: 0.5,
};

function clampNumeric(value: unknown, min: number, max: number, fallback: number): number {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    (typeof value === 'string' && value.trim() === '')
  ) {
    return fallback;
  }
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(Math.max(numeric, min), max);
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
      rightPaneWidth: clampNumeric(
        data['rightPaneWidth'],
        MIN_PANE_WIDTH,
        MAX_PANE_WIDTH,
        DEFAULT_STATE.rightPaneWidth,
      ),
      leftSidebarWidth: clampNumeric(
        data['leftSidebarWidth'],
        MIN_SIDEBAR_WIDTH,
        MAX_SIDEBAR_WIDTH,
        DEFAULT_STATE.leftSidebarWidth,
      ),
      filesTreeWidth: clampNumeric(
        data['filesTreeWidth'],
        MIN_FILES_TREE_WIDTH,
        MAX_FILES_TREE_WIDTH,
        DEFAULT_STATE.filesTreeWidth,
      ),
      splitRatio: clampNumeric(
        data['splitRatio'],
        MIN_SPLIT_RATIO,
        MAX_SPLIT_RATIO,
        DEFAULT_STATE.splitRatio,
      ),
    };
  } catch {
    return DEFAULT_STATE;
  }
}

function applyPatch(
  current: WorkspaceLayoutState,
  patch: Partial<WorkspaceLayoutState>,
): WorkspaceLayoutState {
  return {
    isRightPaneOpen: patch.isRightPaneOpen ?? current.isRightPaneOpen,
    rightPanelTab:
      patch.rightPanelTab !== undefined ? validateTab(patch.rightPanelTab) : current.rightPanelTab,
    rightPaneWidth:
      patch.rightPaneWidth !== undefined
        ? clampNumeric(patch.rightPaneWidth, MIN_PANE_WIDTH, MAX_PANE_WIDTH, current.rightPaneWidth)
        : current.rightPaneWidth,
    leftSidebarWidth:
      patch.leftSidebarWidth !== undefined
        ? clampNumeric(
            patch.leftSidebarWidth,
            MIN_SIDEBAR_WIDTH,
            MAX_SIDEBAR_WIDTH,
            current.leftSidebarWidth,
          )
        : current.leftSidebarWidth,
    filesTreeWidth:
      patch.filesTreeWidth !== undefined
        ? clampNumeric(
            patch.filesTreeWidth,
            MIN_FILES_TREE_WIDTH,
            MAX_FILES_TREE_WIDTH,
            current.filesTreeWidth,
          )
        : current.filesTreeWidth,
    splitRatio:
      patch.splitRatio !== undefined
        ? clampNumeric(patch.splitRatio, MIN_SPLIT_RATIO, MAX_SPLIT_RATIO, current.splitRatio)
        : current.splitRatio,
  };
}

export function saveWorkspaceLayout(state: Partial<WorkspaceLayoutState>): void {
  if (typeof localStorage === 'undefined') return;

  try {
    const next = applyPatch(loadWorkspaceLayout(), state);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Silently ignore quota or serialization errors — layout persistence is best-effort.
  }
}

/**
 * Reactive layout store synchronizing layout state across components and command palette.
 */
export const $workspaceLayout = atom<WorkspaceLayoutState>(loadWorkspaceLayout());

function updateLayout(patch: Partial<WorkspaceLayoutState>): void {
  const next = applyPatch($workspaceLayout.get(), patch);
  $workspaceLayout.set(next);
  saveWorkspaceLayout(next);
}

export function toggleRightPane(): void {
  const current = $workspaceLayout.get();
  updateLayout({ isRightPaneOpen: !current.isRightPaneOpen });
}

export function openRightPaneTab(tab: RightRailTab): void {
  updateLayout({ rightPanelTab: validateTab(tab), isRightPaneOpen: true });
}

export function closeRightPane(): void {
  updateLayout({ isRightPaneOpen: false });
}

export function setRightPaneWidthAction(width: number): void {
  updateLayout({ rightPaneWidth: width });
}

export function setLeftSidebarWidthAction(width: number): void {
  updateLayout({ leftSidebarWidth: width });
}

export function setFilesTreeWidthAction(width: number): void {
  updateLayout({ filesTreeWidth: width });
}

export function setSplitRatioAction(ratio: number): void {
  updateLayout({ splitRatio: ratio });
}

/**
 * Attaches window-level horizontal pointer drag tracking and returns a cleanup handle.
 */
export function startHorizontalDrag(
  startX: number,
  onDelta: (deltaX: number) => void,
  onEnd?: () => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  let cleaned = false;
  const onMouseMove = (moveEvt: MouseEvent) => {
    onDelta(moveEvt.clientX - startX);
  };
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mouseup', cleanup);
    window.removeEventListener('blur', cleanup);
    onEnd?.();
  };
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', cleanup);
  window.addEventListener('blur', cleanup);
  return cleanup;
}
