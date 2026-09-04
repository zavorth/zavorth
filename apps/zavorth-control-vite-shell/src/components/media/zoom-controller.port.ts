export interface ZoomTransform {
  readonly scale: number;
  readonly translateX: number;
  readonly translateY: number;
}

export interface ZoomControllerPort {
  read(): ZoomTransform;
  zoomAt(factor: number, centerX: number, centerY: number): ZoomTransform;
  panBy(deltaX: number, deltaY: number): ZoomTransform;
  reset(): ZoomTransform;
  subscribe(listener: (transform: ZoomTransform) => void): () => void;
}

export interface ZoomBounds {
  readonly minScale: number;
  readonly maxScale: number;
}

export const DEFAULT_ZOOM_BOUNDS: ZoomBounds = { minScale: 1, maxScale: 4 };

export function clampScale(scale: number, bounds: ZoomBounds): number {
  if (!Number.isFinite(scale)) return bounds.minScale;
  return Math.min(bounds.maxScale, Math.max(bounds.minScale, scale));
}

/** Pure zoom-anchored transform math (no DOM). */
export function zoomTransformAt(
  current: ZoomTransform,
  factor: number,
  centerX: number,
  centerY: number,
  bounds: ZoomBounds = DEFAULT_ZOOM_BOUNDS,
): ZoomTransform {
  const nextScale = clampScale(current.scale * factor, bounds);
  if (nextScale === current.scale) return current;
  const ratio = nextScale / current.scale;
  return {
    scale: nextScale,
    translateX: centerX - (centerX - current.translateX) * ratio,
    translateY: centerY - (centerY - current.translateY) * ratio,
  };
}

export function createZoomController(bounds: ZoomBounds = DEFAULT_ZOOM_BOUNDS): ZoomControllerPort {
  let transform: ZoomTransform = { scale: 1, translateX: 0, translateY: 0 };
  const listeners = new Set<(transform: ZoomTransform) => void>();
  const emit = (): void => {
    for (const listener of Array.from(listeners)) {
      try {
        listener(transform);
      } catch {
        continue;
      }
    }
  };
  return {
    read: (): ZoomTransform => transform,
    zoomAt: (factor: number, centerX: number, centerY: number): ZoomTransform => {
      transform = zoomTransformAt(transform, factor, centerX, centerY, bounds);
      emit();
      return transform;
    },
    panBy: (deltaX: number, deltaY: number): ZoomTransform => {
      if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) return transform;
      transform = { ...transform, translateX: transform.translateX + deltaX, translateY: transform.translateY + deltaY };
      emit();
      return transform;
    },
    reset: (): ZoomTransform => {
      transform = { scale: 1, translateX: 0, translateY: 0 };
      emit();
      return transform;
    },
    subscribe: (listener: (transform: ZoomTransform) => void): (() => void) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
  };
}

export function transformToCss(transform: ZoomTransform): string {
  return `translate(${transform.translateX}px, ${transform.translateY}px) scale(${transform.scale})`;
}
