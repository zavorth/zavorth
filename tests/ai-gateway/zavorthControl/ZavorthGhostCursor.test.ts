import React from 'react';
import { describe, expect, it } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ZavorthGhostCursor,
  type ZavorthGhostCursorState,
} from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthGhostCursor.js';

describe('ZavorthGhostCursor Living Presence Component Suite', () => {
  it('returns null when state is undefined or visible is false', () => {
    const hiddenHtml = renderToStaticMarkup(
      React.createElement(ZavorthGhostCursor, { state: { visible: false, x: 100, y: 150 } }),
    );
    expect(hiddenHtml).toBe('');

    const nullHtml = renderToStaticMarkup(
      React.createElement(ZavorthGhostCursor, {}),
    );
    expect(nullHtml).toBe('');
  });

  it('renders the cursor with default operator identity badge when visible is true', () => {
    const state: ZavorthGhostCursorState = {
      visible: true,
      x: 240,
      y: 380,
    };

    const html = renderToStaticMarkup(
      React.createElement(ZavorthGhostCursor, { state }),
    );

    expect(html).toContain('data-testid="zv-ghost-cursor"');
    expect(html).toContain('ZAVORTH');
    expect(html).toContain('data-action="idle"');
  });

  it('renders dynamic action labels for inspecting, clicking, and generating', () => {
    const inspectState: ZavorthGhostCursorState = {
      visible: true,
      x: 100,
      y: 200,
      action: 'inspecting',
      targetElementId: 'hero-title',
      operatorLabel: 'Architect AI',
    };

    const html = renderToStaticMarkup(
      React.createElement(ZavorthGhostCursor, { state: inspectState }),
    );

    expect(html).toContain('Inspecting [hero-title]');
    expect(html).toContain('Architect AI');
    expect(html).toContain('data-action="inspecting"');
  });

  it('renders active node frame and rollback action when bounds and diffHash are present', () => {
    const patchState: ZavorthGhostCursorState = {
      visible: true,
      x: 350,
      y: 420,
      action: 'clicking',
      diffHash: 'a7b8c9d',
      activeNodeBounds: { x: 300, y: 400, width: 200, height: 100 },
    };

    const html = renderToStaticMarkup(
      React.createElement(ZavorthGhostCursor, {
        state: patchState,
        onRollback: () => {},
      }),
    );

    expect(html).toContain('data-action="clicking"');
    expect(html).toContain('Applying patch');
    expect(html).toContain('Revert change (a7b8c9d)');
    expect(html).toContain('300px');
  });
});
