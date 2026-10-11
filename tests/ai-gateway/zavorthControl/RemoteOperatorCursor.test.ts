import React from 'react';
import { describe, expect, it } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  RemoteOperatorCursor,
  RemoteOperatorCursors,
  type RemoteOperatorCursorState,
} from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/RemoteOperatorCursor.js';

describe('RemoteOperatorCursor Component Suite', () => {
  it('returns null when cursors array is empty or undefined', () => {
    const emptyHtml = renderToStaticMarkup(
      React.createElement(RemoteOperatorCursors, { cursors: [] }),
    );
    expect(emptyHtml).toBe('');

    const undefinedHtml = renderToStaticMarkup(
      React.createElement(RemoteOperatorCursors, {}),
    );
    expect(undefinedHtml).toBe('');
  });

  it('renders remote cursor with operator identity badge and canonical color', () => {
    const cursor: RemoteOperatorCursorState = {
      actorId: 'user_bob_42',
      displayName: 'Bob Dylan',
      color: '#38bdf8',
      x: 180,
      y: 320,
    };

    const html = renderToStaticMarkup(
      React.createElement(RemoteOperatorCursor, { cursor }),
    );

    expect(html).toContain('data-testid="zv-remote-cursor"');
    expect(html).toContain('data-actor-id="user_bob_42"');
    expect(html).toContain('Bob Dylan');
    expect(html).toContain('#38bdf8');
  });

  it('renders typing indicator when isTyping is true', () => {
    const cursor: RemoteOperatorCursorState = {
      actorId: 'user_charlie',
      displayName: 'Charlie',
      color: '#a78bfa',
      x: 200,
      y: 400,
      isTyping: true,
    };

    const html = renderToStaticMarkup(
      React.createElement(RemoteOperatorCursor, { cursor }),
    );

    expect(html).toContain('editando');
    expect(html).toContain('animate-ping');
  });

  it('renders remote selection bounding box when bounds are present', () => {
    const cursor: RemoteOperatorCursorState = {
      actorId: 'user_david',
      displayName: 'David',
      color: '#22c55e',
      x: 250,
      y: 300,
      activeNodeId: 'hero_heading',
      bounds: { x: 220, y: 280, width: 300, height: 80 },
    };

    const html = renderToStaticMarkup(
      React.createElement(RemoteOperatorCursor, { cursor }),
    );

    expect(html).toContain('data-testid="zv-remote-selection-box"');
    expect(html).toContain('hero_heading');
    expect(html).toContain('220px');
    expect(html).toContain('300px');
  });
});
