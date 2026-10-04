import type { DockMode, DockViewType, SentinelMood, SubagentLayoutMode } from './types';

export interface ViewGeometrySpec {
  height: number;
  sentinelX: number;
  sentinelY: number | null;
  sentinelDiameter: number;
  subagentMode: SubagentLayoutMode;
}

export interface SentinelPlacementSpec {
  centerX: number;
  centerY: number;
  diameter: number;
  opacity: number;
}

export const DOCK_GEOMETRY = {
  DESKTOP_BOUNDS_WIDTH: 720,
  DESKTOP_BOUNDS_HEIGHT: 320,
  COLLAPSED_SLOT_WIDTH: 184,
  COLLAPSED_SLOT_HEIGHT: 32,
  COMPACT_STAGE_WIDTH: 288,
  EXPANDED_STAGE_WIDTH: 640,
  CORNER_RADIUS_COLLAPSED: 14,
  CORNER_RADIUS_EXPANDED: 22,
  WAKE_SENSOR_WIDTH: 240,
  WAKE_SENSOR_HEIGHT: 6,
  OVERHANG_MARGIN: 40,
  HIT_TEST_MARGIN: 14,
} as const;

export const DOCK_VIEW_SPECS: Record<DockViewType, ViewGeometrySpec> = {
  overview: { height: 160, sentinelX: 68, sentinelY: null, sentinelDiameter: 58, subagentMode: 'pills' },
  empty: { height: 160, sentinelX: 70, sentinelY: null, sentinelDiameter: 62, subagentMode: 'none' },
  approval: { height: 160, sentinelX: 62, sentinelY: null, sentinelDiameter: 56, subagentMode: 'column' },
  question: { height: 160, sentinelX: 62, sentinelY: null, sentinelDiameter: 56, subagentMode: 'column' },
  error: { height: 160, sentinelX: 62, sentinelY: null, sentinelDiameter: 58, subagentMode: 'column' },
  finished: { height: 160, sentinelX: 62, sentinelY: null, sentinelDiameter: 58, subagentMode: 'column' },
  confused: { height: 160, sentinelX: 76, sentinelY: null, sentinelDiameter: 66, subagentMode: 'column' },
  upload: { height: 176, sentinelX: 140, sentinelY: 104, sentinelDiameter: 62, subagentMode: 'column' },
  uploading: { height: 176, sentinelX: 46, sentinelY: 103, sentinelDiameter: 20, subagentMode: 'none' },
  choose: { height: 176, sentinelX: 60, sentinelY: 101, sentinelDiameter: 52, subagentMode: 'column' },
  mail: { height: 240, sentinelX: 56, sentinelY: null, sentinelDiameter: 46, subagentMode: 'column' },
  prompt: { height: 160, sentinelX: 52, sentinelY: null, sentinelDiameter: 44, subagentMode: 'column' },
  searching: { height: 160, sentinelX: 52, sentinelY: null, sentinelDiameter: 44, subagentMode: 'column' },
  result: { height: 160, sentinelX: 52, sentinelY: null, sentinelDiameter: 44, subagentMode: 'column' },
  note: { height: 160, sentinelX: 60, sentinelY: null, sentinelDiameter: 50, subagentMode: 'column' },
  settings: { height: 160, sentinelX: 54, sentinelY: null, sentinelDiameter: 46, subagentMode: 'none' },
  greeting: { height: 150, sentinelX: 320, sentinelY: 90, sentinelDiameter: 0, subagentMode: 'none' },
};

export function calculatePromptHeight(itemCount: number): number {
  return Math.min(300, 240 + itemCount * 40);
}

export function computeDockDimensions(
  mode: DockMode,
  activeView: DockViewType,
  chatTurnCount = 0,
): { width: number; height: number } {
  if (mode === 'hidden') {
    return { width: DOCK_GEOMETRY.COLLAPSED_SLOT_WIDTH, height: 0 };
  }
  if (mode === 'compact') {
    return { width: DOCK_GEOMETRY.COMPACT_STAGE_WIDTH, height: DOCK_GEOMETRY.COLLAPSED_SLOT_HEIGHT };
  }
  const height =
    activeView === 'prompt'
      ? calculatePromptHeight(chatTurnCount)
      : DOCK_VIEW_SPECS[activeView].height;
  return { width: DOCK_GEOMETRY.EXPANDED_STAGE_WIDTH, height };
}

export function computeSentinelPlacement(
  mode: DockMode,
  activeView: DockViewType,
  dockHeight: number,
  ingestionProgress = 0,
): SentinelPlacementSpec {
  if (mode === 'hidden') {
    return { centerX: 46, centerY: 16, diameter: 6, opacity: 0 };
  }
  if (mode === 'compact') {
    return { centerX: 40, centerY: 16, diameter: 20, opacity: 1 };
  }

  const spec = DOCK_VIEW_SPECS[activeView];
  if (activeView === 'uploading') {
    return {
      centerX: 36 + ingestionProgress * 526,
      centerY: spec.sentinelY ?? 103,
      diameter: spec.sentinelDiameter,
      opacity: 1,
    };
  }

  if (spec.sentinelY !== null) {
    return {
      centerX: spec.sentinelX,
      centerY: spec.sentinelY,
      diameter: spec.sentinelDiameter,
      opacity: 1,
    };
  }

  const headerBottomOffset = 42;
  const standardCardHeight = 84;
  const centerY = headerBottomOffset + (dockHeight - headerBottomOffset - standardCardHeight) / 2 + standardCardHeight / 2;
  return {
    centerX: spec.sentinelX,
    centerY,
    diameter: spec.sentinelDiameter,
    opacity: 1,
  };
}

export function resolveSentinelGlowColor(mood: SentinelMood): string {
  switch (mood) {
    case 'working':
      return '#10B981'; // Zavorth Emerald
    case 'thinking':
      return '#A78BFA';
    case 'searching':
      return '#6366F1';
    case 'approval':
      return '#F5A524';
    case 'error':
      return '#F4505E';
    case 'finished':
      return '#34D399';
    case 'ratelimit':
      return '#F59E0B';
    default:
      return '#10B981';
  }
}

export function resolveSentinelGlowOpacity(mood: SentinelMood): number {
  if (mood === 'idle' || mood === 'sleeping') return 0.15;
  if (mood === 'dizzy') return 0;
  return 0.65;
}
