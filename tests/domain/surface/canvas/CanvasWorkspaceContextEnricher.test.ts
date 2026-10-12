/**
 * CanvasWorkspaceContextEnricher tests — Marco G3: incremental-editing
 * context enrichment.
 *
 * Covered: create mode (no current canvas), incremental mode with a
 * document (flat inventory walk, container anchors in the hints, project
 * facts preserved), incremental mode with a bare node list, and nested
 * container inventory.
 */

import { describe, expect, it } from '@jest/globals';
import { CanvasWorkspaceContextEnricher } from '../../../../src/domain/surface/canvas/application/services/CanvasWorkspaceContextEnricher.js';
import type { CanvasDocument } from '../../../../src/domain/surface/canvas/domain/CanvasNodeSchemas.js';

const enricher = new CanvasWorkspaceContextEnricher();

const currentDocument: CanvasDocument = {
  schemaVersion: '1.0.0',
  canvasId: 'canvas-live',
  title: 'Ops overview',
  nodes: [
    {
      id: 'root',
      type: 'container',
      title: 'Root container',
      layout: 'grid',
      children: [
        { id: 'card-1', type: 'card', title: 'Status', body: 'Nominal.' },
        {
          id: 'nested',
          type: 'container',
          layout: 'stack',
          children: [{ id: 'card-nested', type: 'card', title: 'Inner', body: 'Inner body.' }],
        },
      ],
    },
  ],
};

describe('CanvasWorkspaceContextEnricher — create mode', () => {
  it('emits create mode with creation hints when no canvas is provided', () => {
    const enriched = enricher.enrich({ projectContext: { team: 'sre' } });

    expect(enriched.canvasMode).toBe('create');
    expect(enriched.inventory).toEqual([]);
    expect(enriched.currentNodes).toEqual([]);
    expect(enriched.canvasId).toBeNull();
    expect(enriched.incrementalHints[0]).toContain('brand-new canvas');
    expect(enriched.project).toEqual({ team: 'sre' });
  });

  it('defaults the project facts to an empty object', () => {
    const enriched = enricher.enrich({});
    expect(enriched.project).toEqual({});
  });
});

describe('CanvasWorkspaceContextEnricher — incremental mode', () => {
  it('walks the full node inventory with titles and direct child counts', () => {
    const enriched = enricher.enrich({ currentCanvas: currentDocument });

    expect(enriched.canvasMode).toBe('incremental');
    expect(enriched.canvasId).toBe('canvas-live');
    expect(enriched.canvasTitle).toBe('Ops overview');

    const byId = new Map(enriched.inventory.map((entry) => [entry.id, entry]));
    expect(byId.get('root')).toEqual({ id: 'root', type: 'container', title: 'Root container', childCount: 2 });
    expect(byId.get('card-1')).toEqual({ id: 'card-1', type: 'card', title: 'Status', childCount: 0 });
    expect(byId.get('nested')).toEqual({ id: 'nested', type: 'container', title: null, childCount: 1 });
    expect(byId.get('card-nested')?.type).toBe('card');
  });

  it('names the existing containers as anchors in the incremental hints', () => {
    const enriched = enricher.enrich({ currentCanvas: currentDocument });

    const hints = enriched.incrementalHints.join('\n');
    expect(hints).toContain('Edit the EXISTING canvas incrementally');
    expect(hints).toContain('"root" (title "Root container")');
    expect(hints).toContain('Add new nodes beside the anchor the user references.');
  });

  it('accepts a bare node list (canvasId and title null)', () => {
    const enriched = enricher.enrich({ currentCanvas: currentDocument.nodes });

    expect(enriched.canvasMode).toBe('incremental');
    expect(enriched.canvasId).toBeNull();
    expect(enriched.canvasTitle).toBeNull();
    expect(enriched.currentNodes).toHaveLength(1);
    expect(enriched.inventory).toHaveLength(4);
  });

  it('guides root-container creation when the canvas has no containers', () => {
    const enriched = enricher.enrich({
      currentCanvas: [{ id: 'lonely', type: 'metric', label: 'Uptime', value: '99.9%' }],
    });

    expect(enriched.incrementalHints.some((hint) => hint.includes('no containers yet'))).toBe(true);
  });
});
