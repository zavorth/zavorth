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

    expect(html).toContain('zv-ghost-cursor');
    expect(html).toContain('Zavorth Copilot');
    expect(html).toContain('Design Engineer');
    expect(html).toContain('data-action="idle"');
    expect(html).toContain('translate3d(240px, 380px, 0)');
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

    expect(html).toContain('Inspecting #hero-title');
    expect(html).toContain('Architect AI');
    expect(html).toContain('data-action="inspecting"');
  });

  it('renders the click ripple ring and clicking modifier class when action is clicking', () => {
    const clickState: ZavorthGhostCursorState = {
      visible: true,
      x: 350,
      y: 420,
      action: 'clicking',
    };

    const html = renderToStaticMarkup(
      React.createElement(ZavorthGhostCursor, { state: clickState }),
    );

    expect(html).toContain('zv-ghost-cursor--clicking');
    expect(html).toContain('zv-ghost-cursor__ripple');
    expect(html).toContain('Selecting variant');
  });
});
