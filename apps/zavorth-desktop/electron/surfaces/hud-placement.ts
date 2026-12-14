/**
 * HUD pointer placement.
 *
 * A HUD surface is parked near the pointer when the operator taps the
 * global chord. The window keeps its size; only the origin moves, and the
 * whole window stays inside the display work area so no edge becomes
 * unreachable.
 *
 * Native Wayland withholds global window coordinates from clients, so
 * placement is honestly unavailable there: callers get `false` instead of
 * a window that pretends to have moved.
 */

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface WindowSize {
  readonly width: number;
  readonly height: number;
}

export interface WorkArea {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface HudPlacementOptions {
  readonly pointer: ScreenPoint;
  readonly size: WindowSize;
  readonly workArea: WorkArea;
  /** Distance between the pointer and the HUD's top edge. */
  readonly pointerGap?: number;
}

const DEFAULT_POINTER_GAP = 8;

function clampToRange(value: number, minimum: number, maximum: number): number {
  // A window larger than the work area cannot be contained; its top-left
  // edge is the only reachable anchor.
  if (maximum < minimum) {
    return minimum;
  }

  return Math.min(Math.max(value, minimum), maximum);
}

/** Origin that puts the HUD's top-center just below the pointer. */
export function placeHudNearPointer(options: HudPlacementOptions): ScreenPoint {
  const { pointer, size, workArea } = options;
  const gap =
    typeof options.pointerGap === 'number' && Number.isFinite(options.pointerGap)
      ? Math.max(0, options.pointerGap)
      : DEFAULT_POINTER_GAP;

  return {
    x: clampToRange(
      Math.round(pointer.x - size.width / 2),
      workArea.x,
      workArea.x + workArea.width - size.width,
    ),
    y: clampToRange(Math.round(pointer.y + gap), workArea.y, workArea.y + workArea.height - size.height),
  };
}

/**
 * Whether this process may choose global window coordinates. Wayland
 * sessions paint through the compositor, so `setBounds` position is not a
 * client decision; an explicit X11 session (or XWayland, which sets
 * `DISPLAY`) still places windows normally.
 */
export function canPlaceHudWindow(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (platform !== 'linux') {
    return true;
  }

  const nativeWayland =
    env.XDG_SESSION_TYPE === 'wayland' || (Boolean(env.WAYLAND_DISPLAY) && !env.DISPLAY);

  return !nativeWayland;
}
