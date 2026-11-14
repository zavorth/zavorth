/**
 * Surface experience presentation catalog.
 *
 * Each product surface declares its own experience presentation copy:
 * the display label used in navigation hints and the guidance shown when
 * the surface is active. Consumers consult the declaration by surface id
 * and never branch on surface names; a surface without a declaration gets
 * the caller's generic fallback (fail-soft).
 */

import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';



export type SurfaceExperiencePresentation = {
  /** Product surface id, e.g. 'telegram', 'zavorthControl'. */
  surface: string;
  /** Declared display label for navigation hints. */
  label: string;
  /**
   * Declared guidance copy for the active surface. Null means the surface
   * has no fixed guidance and callers fall back to their own default.
   */
  guidance: string | null;
};

const SURFACE_EXPERIENCE_PRESENTATIONS: Record<string, SurfaceExperiencePresentation> = {
  telegram: {
    surface: CHANNEL_IDS.telegram,
    label: 'Telegram',
    guidance: 'Keep messages compact, actionable and approval-first.',
  },
  web: {
    surface: 'web',
    label: 'ZavorthControl',
    guidance: 'Show visual state, receipts, approvals and history without blocking conversation.',
  },
  zavorthControl: {
    surface: 'zavorthControl',
    label: 'ZavorthControl',
    guidance: 'Show visual state, receipts, approvals and history without blocking conversation.',
  },
  api: {
    surface: 'api',
    label: 'API',
    guidance: 'Return stable structured data and avoid presentation-only wording.',
  },
  cli: {
    surface: 'cli',
    label: 'Terminal',
    guidance: null,
  },
};

/** Get the experience presentation declared by a surface. Returns null when undeclared. */
export function resolveSurfaceExperiencePresentation(surface: string): SurfaceExperiencePresentation | null {
  const key = String(surface || '').trim();
  if (!key) {
    return null;
  }
  return SURFACE_EXPERIENCE_PRESENTATIONS[key] ?? null;
}
