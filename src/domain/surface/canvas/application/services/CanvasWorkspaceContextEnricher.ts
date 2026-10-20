/**
 * CanvasWorkspaceContextEnricher — Marco G3: turns the current canvas state
 * plus project facts into the enriched generation context that powers
 * INCREMENTAL editing instructions (e.g. "add a metric card beside container
 * X") instead of blind regeneration.
 *
 * Pure and deterministic: no I/O, no provider calls. The enriched context is
 * JSON-serializable and flows through CanvasGenerationRequest.context into
 * the provider port.
 */

import type { CanvasDocument, CanvasNode } from '../../domain/CanvasNodeSchemas.js';
import { DIAGNOSTIC_CARD_TITLE_PREFIX } from '../../../../../presentation/surface/canvas/nodes/diagnostic.js';

export interface CanvasWorkspaceContextInput {
  /** The current canvas document (or a bare node list) when editing incrementally. */
  currentCanvas?: CanvasDocument | CanvasNode[];
  /** Project-level facts injected by the Studio. */
  projectContext?: Record<string, unknown>;
  /** Output language for human-readable node text (default 'pt-BR'). */
  outputLanguage?: string;
}

export interface CanvasNodeInventoryEntry {
  id: string;
  type: CanvasNode['type'];
  title: string | null;
  childCount: number;
}

export type EnrichedCanvasContext = {
  /** 'incremental' when a current canvas was provided; 'create' otherwise. */
  canvasMode: 'incremental' | 'create';
  /** Compact flat inventory of the existing nodes (incremental mode). */
  inventory: CanvasNodeInventoryEntry[];
  /** The current node tree as provided (incremental mode). */
  currentNodes: CanvasNode[];
  /** Canvas title/canvasId when a document was provided. */
  canvasId: string | null;
  canvasTitle: string | null;
  /** Deterministic incremental-editing instructions for the generator. */
  incrementalHints: string[];
  /** Output language for human-readable node text (G4; default 'pt-BR'). */
  outputLanguage: string;
  /** G9.2: diagnostic nodes from the current tree (previous generation failures). */
  failedNodes: { id: string; reason: string; originalType: string }[];
  /** Project-level facts (verbatim). */
  project: Record<string, unknown>;
} & Record<string, unknown>;

export class CanvasWorkspaceContextEnricher {
  /**
   * Builds the enriched generation context. With a current canvas the mode
   * is 'incremental' and the hints instruct the generator to preserve and
   * extend the existing tree; without one the mode is 'create'.
   */
  public enrich(input: CanvasWorkspaceContextInput): EnrichedCanvasContext {
    const outputLanguage =
      typeof input.outputLanguage === 'string' && input.outputLanguage.trim().length > 0
        ? input.outputLanguage.trim()
        : 'pt-BR';
    const currentCanvas = input.currentCanvas;
    if (!currentCanvas) {
      return {
        canvasMode: 'create',
        inventory: [],
        currentNodes: [],
        canvasId: null,
        canvasTitle: null,
        outputLanguage,
        incrementalHints: [
          'Create a brand-new canvas document from scratch based on the user request.',
        ],
        failedNodes: [],
        project: input.projectContext ?? {},
      };
    }

    const canvasId = Array.isArray(currentCanvas) ? null : currentCanvas.canvasId;
    const canvasTitle = Array.isArray(currentCanvas) ? null : currentCanvas.title;
    const nodes = Array.isArray(currentCanvas) ? currentCanvas : currentCanvas.nodes;

    const inventory: CanvasNodeInventoryEntry[] = [];
    this.collectInventory(nodes, inventory);
    const failedNodes = this.extractFailedNodes(nodes);

    return {
      canvasMode: 'incremental',
      inventory,
      currentNodes: nodes,
      canvasId,
      canvasTitle,
      outputLanguage,
      incrementalHints: this.buildIncrementalHints(inventory),
      failedNodes,
      project: input.projectContext ?? {},
    };
  }

  /** G9.2: extracts diagnostic cards from the tree as failedNodes entries. */
  private extractFailedNodes(
    nodes: readonly CanvasNode[],
  ): { id: string; reason: string; originalType: string }[] {
    const failed: { id: string; reason: string; originalType: string }[] = [];
    const walk = (list: readonly CanvasNode[]): void => {
      for (const node of list) {
        if (node.type === 'card' && node.title.startsWith(DIAGNOSTIC_CARD_TITLE_PREFIX)) {
          const reasonMatch = node.body.match(/Reason: (.+?)\./);
          failed.push({
            id: node.id,
            reason: reasonMatch?.[1] ?? 'unknown validation failure',
            originalType: 'card',
          });
        }
        if (node.type === 'container') {
          walk(node.children);
        }
      }
    };
    walk(nodes);
    return failed;
  }


  /** Flat inventory walk (containers report their direct child count). */
  private collectInventory(
    nodes: readonly CanvasNode[],
    inventory: CanvasNodeInventoryEntry[],
  ): void {
    for (const node of nodes) {
      inventory.push({
        id: node.id,
        type: node.type,
        title: 'title' in node && typeof node.title === 'string' ? node.title : null,
        childCount: node.type === 'container' ? node.children.length : 0,
      });
      if (node.type === 'container') {
        this.collectInventory(node.children, inventory);
      }
    }
  }

  /** Deterministic incremental-editing instructions naming the existing containers. */
  private buildIncrementalHints(inventory: readonly CanvasNodeInventoryEntry[]): string[] {
    const hints = [
      'Edit the EXISTING canvas incrementally: preserve current nodes, do not remove them and do not duplicate them.',
      'Return the FULL updated document (existing nodes unchanged plus the requested additions/mutations).',
    ];
    const containers = inventory.filter((entry) => entry.type === 'container');
    if (containers.length > 0) {
      const named = containers
        .slice(0, 12)
        .map((container) =>
          `"${container.id}"${container.title ? ` (title "${container.title}")` : ''}`,
        )
        .join(', ');
      hints.push(
        `Existing containers available as anchors for additions: ${named}. Add new nodes beside the anchor the user references.`,
      );
    } else {
      hints.push('The current canvas has no containers yet: create a root container for the requested additions.');
    }
    return hints;
  }
}
