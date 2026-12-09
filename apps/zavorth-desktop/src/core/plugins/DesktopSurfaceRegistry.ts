import type React from 'react';
import { atom } from 'nanostores';

export interface DesktopSurfaceRenderContext {
  readonly onNavigateBack: () => void;
  readonly className?: string;
}

export interface DesktopSurfaceRegistration {
  readonly id: string;
  readonly pluginId: string;
  readonly title: string;
  readonly order?: number;
  readonly render: (ctx: DesktopSurfaceRenderContext) => React.ReactNode;
}

export const $registeredDesktopSurfaces = atom<readonly DesktopSurfaceRegistration[]>([]);

/**
 * Registers a first-class Desktop shell surface contributed by a built-in or runtime plugin.
 * Returns a reversible disposer that removes the surface when its plugin unloads.
 */
export function registerDesktopSurface(entry: DesktopSurfaceRegistration): () => void {
  const id = entry.id.trim();
  if (!id) {
    throw new Error('DesktopSurfaceRegistration requires a non-empty id.');
  }
  const normalized: DesktopSurfaceRegistration = { ...entry, id };
  const current = $registeredDesktopSurfaces.get();
  const next = [...current.filter((item) => item.id !== id), normalized].sort(
    (a, b) => (a.order ?? 100) - (b.order ?? 100),
  );
  $registeredDesktopSurfaces.set(next);
  return () => {
    $registeredDesktopSurfaces.set(
      $registeredDesktopSurfaces.get().filter((item) => item.id !== id),
    );
  };
}

export function getDesktopSurface(surfaceId: string): DesktopSurfaceRegistration | null {
  return $registeredDesktopSurfaces.get().find((item) => item.id === surfaceId) ?? null;
}

export function listDesktopSurfaces(): readonly DesktopSurfaceRegistration[] {
  return $registeredDesktopSurfaces.get();
}

export function resetDesktopSurfaceRegistryForTests(): void {
  $registeredDesktopSurfaces.set([]);
}
