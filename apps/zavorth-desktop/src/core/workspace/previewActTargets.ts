import type { PreviewActDriver } from './previewActDriver.js';

/**
 * Live preview targets, keyed by surface id.
 *
 * A preview pane registers itself when its guest page mounts. The gateway
 * request resolves the pane the operator is looking at first, then any live
 * pane, so an agent never drives a page the person cannot see when a visible
 * one exists.
 */

export interface PreviewActTarget {
  readonly id: string;
  readonly label?: string;
  readonly driver: PreviewActDriver;
}

const targets = new Map<string, PreviewActTarget>();
let activeTargetId: string | null = null;

export function registerPreviewActTarget(target: PreviewActTarget): () => void {
  targets.set(target.id, target);
  activeTargetId = target.id;
  return () => {
    if (targets.get(target.id) === target) {
      targets.delete(target.id);
    }
    if (activeTargetId === target.id) {
      activeTargetId = targets.keys().next().value ?? null;
    }
  };
}

export function setActivePreviewActTarget(id: string | null): void {
  if (id && targets.has(id)) {
    activeTargetId = id;
  } else if (id === null) {
    activeTargetId = null;
  }
}

export function resolvePreviewActTarget(id?: string | null): PreviewActTarget | null {
  if (id) {
    return targets.get(id) ?? null;
  }
  if (activeTargetId) {
    const active = targets.get(activeTargetId);
    if (active) return active;
  }
  const fallback = targets.values().next();
  return fallback.done ? null : fallback.value;
}

export function hasLivePreviewActTarget(): boolean {
  return targets.size > 0;
}

export function resetPreviewActTargets(): void {
  targets.clear();
  activeTargetId = null;
}
