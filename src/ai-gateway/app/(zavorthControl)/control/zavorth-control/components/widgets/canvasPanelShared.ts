/**
 * canvasPanelShared — small pure helpers shared between the
 * ZavorthControlCanvasPanel orchestrator and its studio widgets.
 * Extracted verbatim from the panel (FASE 3). Zero runtime deps.
 */
import type { CanvasTabId, CanvasTabKind } from './canvasPanelTypes.js';

/**
 * Normalizes tab names including aliases ('code' -> 'editor', 'preview' -> 'markdown', 'spatial' -> 'nodemap').
 */
function normalizeTabKind(tab?: CanvasTabKind | CanvasTabId): CanvasTabKind {
  if (!tab) return 'editor';
  if (tab === 'code') return 'editor';
  if (tab === 'preview') return 'markdown';
  if (tab === 'spatial') return 'nodemap';
  return tab as CanvasTabKind;
}

/**
 * Normalizes split ratio prop to a standard 0.2 - 0.8 fraction.
 */
function normalizeSplitRatio(ratio?: number): number {
  if (ratio === undefined || ratio === null || Number.isNaN(ratio)) return 0.35;
  const val = ratio > 1 ? ratio / 100 : ratio;
  return Math.min(0.8, Math.max(0.2, val));
}

export { normalizeTabKind, normalizeSplitRatio };
