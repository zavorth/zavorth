/**
 * CanvasDocumentRenderer tests â€” Marco G6: structural rendering of the five
 * canvas node families through react-dom/server (renderToStaticMarkup), the
 * diagnostic-card warning variant, per-node error isolation, and Beds token
 * adherence.
 */

import { describe, expect, it } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement, type ReactNode } from 'react';
import { CanvasDocumentRenderer } from '../../../../../src/domain/surface/canvas/presentation/CanvasDocumentRenderer.js';
import { CanvasErrorBoundary } from '../../../../../src/domain/surface/canvas/presentation/CanvasErrorBoundary.js';
import { CanvasBedsTokens } from '../../../../../src/domain/surface/canvas/presentation/tokens.js';
import { DIAGNOSTIC_CARD_TITLE_PREFIX } from '../../../../../src/domain/surface/canvas/presentation/nodes/diagnostic.js';
import type { CanvasDocument } from '../../../../../src/domain/surface/canvas/domain/CanvasNodeSchemas.js';

const fullDocument: CanvasDocument = {
  schemaVersion: '1.0.0',
  canvasId: 'canvas-render',
  title: 'Ops overview',
  nodes: [
    {
      id: 'root',
      type: 'container',
      title: 'Root container',
      layout: 'grid',
      children: [
        { id: 'metric-1', type: 'metric', label: 'Latency', value: 120, unit: 'ms', trend: 'down', delta: '-8%' },
        { id: 'card-1', type: 'card', title: 'Status', body: 'All systems nominal.' },
        {
          id: 'flow-1',
          type: 'flow',
          title: 'Deploy pipeline',
          steps: [
            { label: 'build', status: 'done' },
            { label: 'deploy', status: 'active' },
            { label: 'verify', status: 'pending' },
          ],
        },
        {
          id: 'ticker-1',
          type: 'ticker',
          items: [
            { label: 'CPU', value: '31%' },
            { label: 'MEM', value: '58%' },
          ],
        },
        {
          id: 'nested',
          type: 'container',
          layout: 'columns',
          children: [{ id: 'card-nested', type: 'card', title: 'Nested', body: 'Inner card.' }],
        },
        {
          id: 'diag-1',
          type: 'card',
          title: `${DIAGNOSTIC_CARD_TITLE_PREFIX} nodes[2]`,
          body: 'Original id: bad-1. Reason: unsupported node type "alien".',
        },
      ],
    },
  ],
};

describe('CanvasDocumentRenderer â€” node family rendering', () => {
  it('renders all five node families structurally', () => {
    const markup = renderToStaticMarkup(createElement(CanvasDocumentRenderer, { document: fullDocument }));

    expect(markup).toContain('data-canvas-type="container"');
    expect(markup).toContain('data-canvas-type="card"');
    expect(markup).toContain('data-canvas-type="metric"');
    expect(markup).toContain('data-canvas-type="flow"');
    expect(markup).toContain('data-canvas-type="ticker"');
    // Recursion: the nested container is rendered inside the root.
    expect(markup).toContain('Inner card.');
  });

  it('renders the root envelope with canvas identity and schema version', () => {
    const markup = renderToStaticMarkup(createElement(CanvasDocumentRenderer, { document: fullDocument }));
    expect(markup).toContain('data-canvas-root="canvas-render"');
    expect(markup).toContain('data-canvas-schema-version="1.0.0"');
    expect(markup).toContain('Ops overview');
  });

  it('renders metric values in tabular monospace with the trend glyph', () => {
    const markup = renderToStaticMarkup(createElement(CanvasDocumentRenderer, { document: fullDocument }));
    expect(markup).toContain('Latency');
    expect(markup).toContain('120');
    expect(markup).toContain('-8%');
    expect(markup).toContain('JetBrains Mono');
  });

  it('renders flow step statuses as pills', () => {
    const markup = renderToStaticMarkup(createElement(CanvasDocumentRenderer, { document: fullDocument }));
    expect(markup).toContain('build');
    expect(markup).toContain('deploy');
    expect(markup).toContain('verify');
  });

  it('renders ticker items with labels and values', () => {
    const markup = renderToStaticMarkup(createElement(CanvasDocumentRenderer, { document: fullDocument }));
    expect(markup).toContain('CPU');
    expect(markup).toContain('31%');
  });

  it('renders the diagnostic card from partial salvage with the warning surface', () => {
    const markup = renderToStaticMarkup(createElement(CanvasDocumentRenderer, { document: fullDocument }));
    expect(markup).toContain(`${DIAGNOSTIC_CARD_TITLE_PREFIX} nodes[2]`);
    expect(markup).toContain('bad-1');
    expect(markup).toContain(CanvasBedsTokens.color.warningBorder);
  });

  it('adheres to the Beds tokens (surfaces, borders, radius)', () => {
    const markup = renderToStaticMarkup(createElement(CanvasDocumentRenderer, { document: fullDocument }));
    expect(markup).toContain(CanvasBedsTokens.color.card);
    expect(markup).toContain(CanvasBedsTokens.color.borderSubtle);
    expect(markup).toContain(CanvasBedsTokens.radius.md);
    expect(markup).toContain('Segoe UI');
  });
});

describe('CanvasErrorBoundary - per-node error isolation', () => {
  it('maps a render error to the degraded state via getDerivedStateFromError', () => {
    const state = CanvasErrorBoundary.getDerivedStateFromError(new Error('render exploded'));
    expect(state.error).toBeInstanceOf(Error);
    expect(state.error?.message).toBe('render exploded');
  });

  it('renders children unchanged when no error occurred (passthrough)', () => {
    const markup = renderToStaticMarkup(
      createElement(
        CanvasErrorBoundary,
        { nodeId: 'healthy' },
        createElement('div', null, 'healthy sibling'),
      ),
    );
    expect(markup).toContain('healthy sibling');
    expect(markup).not.toContain('data-canvas-error');
  });
});
});
