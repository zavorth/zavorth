/**
 * Diagnostic contract — canonical title prefix stamped by the G4 partial
 * salvage on replacement cards, shared between the salvage engine and the
 * renderer (single source of truth for the diagnostic variant).
 */

import type { CanvasDocument, CanvasNode } from '../../../../domain/surface/canvas/domain/CanvasNodeSchemas.js';

export const DIAGNOSTIC_CARD_TITLE_PREFIX = 'Unsupported node discarded';

/**
 * Extracted failure facts lifted from a diagnostic card, ready to seed the
 * runtime controller's auto-heal flow.
 */
export interface DiagnosticCardHit {
  readonly id: string;
  readonly title: string;
  readonly body: string;
}

/**
 * Locate a salvaged diagnostic card by id inside a canvas document tree.
 * Pure and total: returns null for non-diagnostic or missing nodes.
 */
export function findDiagnosticCard(document: CanvasDocument, nodeId: string): DiagnosticCardHit | null {
  const walk = (nodes: readonly CanvasNode[]): DiagnosticCardHit | null => {
    for (const node of nodes) {
      if (
        node.type === 'card' &&
        node.id === nodeId &&
        node.title.startsWith(DIAGNOSTIC_CARD_TITLE_PREFIX)
      ) {
        return { id: node.id, title: node.title, body: node.body };
      }
      if (node.type === 'container') {
        const inner = walk(node.children);
        if (inner) return inner;
      }
    }
    return null;
  };
  return walk(document.nodes);
}

