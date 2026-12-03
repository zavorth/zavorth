export type DockMode = 'hidden' | 'compact' | 'expanded';

export type DockViewType =
  | 'overview'
  | 'empty'
  | 'approval'
  | 'question'
  | 'error'
  | 'finished'
  | 'confused'
  | 'note'
  | 'settings'
  | 'upload'
  | 'uploading'
  | 'choose'
  | 'prompt'
  | 'searching'
  | 'result'
  | 'mail'
  | 'plan'
  | 'greeting';

export type SentinelMood =
  | 'working'
  | 'thinking'
  | 'searching'
  | 'approval'
  | 'error'
  | 'finished'
  | 'ratelimit'
  | 'idle'
  | 'sleeping'
  | 'dizzy';

export type SubagentLayoutMode = 'column' | 'none' | 'pills';

export interface ViewGeometrySpec {
  readonly height: number;
  readonly sentinelX: number;
  readonly sentinelY: number | null;
  readonly sentinelDiameter: number;
  readonly subagentMode: SubagentLayoutMode;
}

export interface SentinelPlacementSpec {
  readonly centerX: number;
  readonly centerY: number;
  readonly diameter: number;
  readonly opacity: number;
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

export type DockSurfaceCategory =
  | 'standard_card'
  | 'ingestion_drop'
  | 'ingestion_progress'
  | 'ingestion_choice'
  | 'prompt_dialog'
  | 'system_dialog'
  | 'plan_limits'
  | 'greeting_stage';

interface CategoryLayoutDescriptor {
  readonly nominalHeight: number;
  readonly anchorX: number;
  readonly anchorY: number | null;
  readonly orbDiameter: number;
  readonly subagentMode: SubagentLayoutMode;
}

const CATEGORY_LAYOUTS: Record<DockSurfaceCategory, CategoryLayoutDescriptor> = {
  standard_card: {
    nominalHeight: 160,
    anchorX: 64,
    anchorY: null,
    orbDiameter: 58,
    subagentMode: 'column',
  },
  ingestion_drop: {
    nominalHeight: 176,
    anchorX: 72,
    anchorY: 104,
    orbDiameter: 58,
    subagentMode: 'column',
  },
  ingestion_progress: {
    nominalHeight: 176,
    anchorX: 36,
    anchorY: 103,
    orbDiameter: 22,
    subagentMode: 'none',
  },
  ingestion_choice: {
    nominalHeight: 176,
    anchorX: 60,
    anchorY: 101,
    orbDiameter: 52,
    subagentMode: 'column',
  },
  prompt_dialog: {
    nominalHeight: 160,
    anchorX: 52,
    anchorY: null,
    orbDiameter: 44,
    subagentMode: 'column',
  },
  system_dialog: {
    nominalHeight: 240,
    anchorX: 56,
    anchorY: null,
    orbDiameter: 46,
    subagentMode: 'column',
  },
  plan_limits: {
    nominalHeight: 176,
    anchorX: 60,
    anchorY: null,
    orbDiameter: 50,
    subagentMode: 'column',
  },
  greeting_stage: {
    nominalHeight: 150,
    anchorX: 320,
    anchorY: 90,
    orbDiameter: 0,
    subagentMode: 'none',
  },
};

export function resolveViewCategory(view: DockViewType): DockSurfaceCategory {
  switch (view) {
    case 'upload':
      return 'ingestion_drop';
    case 'uploading':
      return 'ingestion_progress';
    case 'choose':
      return 'ingestion_choice';
    case 'prompt':
    case 'searching':
    case 'result':
      return 'prompt_dialog';
    case 'mail':
      return 'system_dialog';
    case 'plan':
      return 'plan_limits';
    case 'greeting':
      return 'greeting_stage';
    case 'overview':
    case 'empty':
    case 'approval':
    case 'question':
    case 'error':
    case 'finished':
    case 'confused':
    case 'note':
    case 'settings':
    default:
      return 'standard_card';
  }
}

export function resolveViewGeometry(view: DockViewType): ViewGeometrySpec {
  const category = resolveViewCategory(view);
  const layout = CATEGORY_LAYOUTS[category];

  if (view === 'overview') {
    return {
      height: layout.nominalHeight,
      sentinelX: 68,
      sentinelY: null,
      sentinelDiameter: 58,
      subagentMode: 'pills',
    };
  }

  if (view === 'empty') {
    return {
      height: layout.nominalHeight,
      sentinelX: 70,
      sentinelY: null,
      sentinelDiameter: 62,
      subagentMode: 'none',
    };
  }

  if (view === 'approval') {
    return {
      height: 184,
      sentinelX: 68,
      sentinelY: null,
      sentinelDiameter: 58,
      subagentMode: 'none',
    };
  }

  return {
    height: layout.nominalHeight,
    sentinelX: layout.anchorX,
    sentinelY: layout.anchorY,
    sentinelDiameter: layout.orbDiameter,
    subagentMode: layout.subagentMode,
  };
}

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
    return {
      width: DOCK_GEOMETRY.COMPACT_STAGE_WIDTH,
      height: DOCK_GEOMETRY.COLLAPSED_SLOT_HEIGHT,
    };
  }

  if (activeView === 'prompt') {
    return {
      width: DOCK_GEOMETRY.EXPANDED_STAGE_WIDTH,
      height: calculatePromptHeight(chatTurnCount),
    };
  }

  const spec = resolveViewGeometry(activeView);
  return {
    width: DOCK_GEOMETRY.EXPANDED_STAGE_WIDTH,
    height: spec.height,
  };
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

  const spec = resolveViewGeometry(activeView);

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
  const centerY =
    headerBottomOffset +
    (dockHeight - headerBottomOffset - standardCardHeight) / 2 +
    standardCardHeight / 2;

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
      return '#10B981';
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
