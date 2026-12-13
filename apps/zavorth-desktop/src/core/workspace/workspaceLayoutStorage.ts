import { atom } from 'nanostores';
import type { RightRailTab } from '@/presentation/zones/workspace/DevPreviewPane';
import { rendererLogger } from '../logging/rendererLogger.js';

export interface WorkspaceLayoutState {
  readonly isRightPaneOpen: boolean;
  readonly rightPanelTab: RightRailTab;
  readonly secondaryRightPanelTab: RightRailTab | null;
  readonly rightPaneWidth: number;
  readonly leftSidebarWidth: number;
  readonly filesTreeWidth: number;
  readonly splitRatio: number;
  readonly rightPaneSplitRatio: number;
  readonly uiScale: number;
}

const STORAGE_KEY = 'zavorth:workspace:layout';

export const MIN_PANE_WIDTH = 240;
export const MAX_PANE_WIDTH = 1040;

export const MIN_SIDEBAR_WIDTH = 180;
export const MAX_SIDEBAR_WIDTH = 420;
export const DEFAULT_SIDEBAR_WIDTH = 248;

export const MIN_FILES_TREE_WIDTH = 120;
export const MAX_FILES_TREE_WIDTH = 360;

export const MIN_SPLIT_RATIO = 0.28;
export const MAX_SPLIT_RATIO = 0.72;

export const MIN_RIGHT_PANE_SPLIT_RATIO = 0.25;
export const MAX_RIGHT_PANE_SPLIT_RATIO = 0.75;

export const MIN_UI_SCALE = 0.75;
export const MAX_UI_SCALE = 1.5;
export const DEFAULT_UI_SCALE = 1;

const VALID_TABS: readonly RightRailTab[] = [
  'terminal',
  'files',
  'browser',
  'screen',
  'sources',
  'changes',
  'session',
  'studio',
  'watches',
  'widget',
];

const DEFAULT_STATE: WorkspaceLayoutState = {
  isRightPaneOpen: false,
  rightPanelTab: 'terminal',
  secondaryRightPanelTab: null,
  rightPaneWidth: 420,
  leftSidebarWidth: DEFAULT_SIDEBAR_WIDTH,
  filesTreeWidth: 175,
  splitRatio: 0.5,
  rightPaneSplitRatio: 0.55,
  uiScale: 1,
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

function validateOptionalTab(tab: unknown): RightRailTab | null {
  if (typeof tab === 'string' && (VALID_TABS as readonly string[]).includes(tab)) {
    return tab as RightRailTab;
  }
  return null;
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
      secondaryRightPanelTab: validateOptionalTab(data['secondaryRightPanelTab']),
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
      rightPaneSplitRatio: clampNumeric(
        data['rightPaneSplitRatio'],
        MIN_RIGHT_PANE_SPLIT_RATIO,
        MAX_RIGHT_PANE_SPLIT_RATIO,
        DEFAULT_STATE.rightPaneSplitRatio,
      ),
      uiScale: clampNumeric(
        data['uiScale'],
        MIN_UI_SCALE,
        MAX_UI_SCALE,
        DEFAULT_STATE.uiScale,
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
    secondaryRightPanelTab:
      patch.secondaryRightPanelTab !== undefined
        ? validateOptionalTab(patch.secondaryRightPanelTab)
        : current.secondaryRightPanelTab,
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
    rightPaneSplitRatio:
      patch.rightPaneSplitRatio !== undefined
        ? clampNumeric(
            patch.rightPaneSplitRatio,
            MIN_RIGHT_PANE_SPLIT_RATIO,
            MAX_RIGHT_PANE_SPLIT_RATIO,
            current.rightPaneSplitRatio,
          )
        : current.rightPaneSplitRatio,
    uiScale:
      patch.uiScale !== undefined
        ? clampNumeric(patch.uiScale, MIN_UI_SCALE, MAX_UI_SCALE, current.uiScale)
        : current.uiScale,
  };
}

export function saveWorkspaceLayout(state: Partial<WorkspaceLayoutState>): void {
  if (typeof localStorage === 'undefined') return;

  try {
    const next = applyPatch(loadWorkspaceLayout(), state);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch (error) { rendererLogger.debug('Silently ignore quota or serialization errors — layout persistence is best-effort.', error); }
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
  const validated = validateTab(tab);
  const current = $workspaceLayout.get();
  const nextWidth =
    validated === 'studio' && current.rightPaneWidth < 720
      ? 760
      : current.rightPaneWidth;
  updateLayout({
    rightPanelTab: validated,
    isRightPaneOpen: true,
    rightPaneWidth: nextWidth,
  });
}

export function closeRightPane(): void {
  updateLayout({ isRightPaneOpen: false });
}

export function openSecondaryRightPaneTab(tab: RightRailTab): void {
  updateLayout({ secondaryRightPanelTab: validateTab(tab), isRightPaneOpen: true });
}

export function closeSecondaryRightPane(): void {
  updateLayout({ secondaryRightPanelTab: null });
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

export function setRightPaneSplitRatioAction(ratio: number): void {
  updateLayout({ rightPaneSplitRatio: ratio });
}

export function setUiScaleAction(scale: number): void {
  updateLayout({ uiScale: scale });
}

export function adjustUiScaleAction(delta: number): void {
  const current = $workspaceLayout.get().uiScale;
  const next = Number((current + delta).toFixed(2));
  updateLayout({ uiScale: next });
}

export function resetUiScaleAction(): void {
  updateLayout({ uiScale: DEFAULT_STATE.uiScale });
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

/**
 * Attaches window-level vertical pointer drag tracking and returns a cleanup handle.
 */
export function startVerticalDrag(
  startY: number,
  onDelta: (deltaY: number) => void,
  onEnd?: () => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  let cleaned = false;
  const onMouseMove = (moveEvt: MouseEvent) => {
    onDelta(moveEvt.clientY - startY);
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

/** Distraction-free Zen / Focus mode toggle (`Ctrl+Shift+Z`). */
export const $isZenFocusMode = atom<boolean>(false);

export function setZenFocusMode(enabled: boolean): void {
  $isZenFocusMode.set(enabled);
  if (typeof document !== 'undefined') {
    if (enabled) {
      document.documentElement.dataset.zenFocus = 'true';
    } else {
      delete document.documentElement.dataset.zenFocus;
    }
  }
}

export function toggleZenFocusMode(): void {
  setZenFocusMode(!$isZenFocusMode.get());
}
