/**
 * findDiagnosticCard tests — pure lookup of salvaged diagnostic cards inside
 * a canvas document tree (drives the per-node retry → auto-heal wiring).
 */

import { describe, expect, it } from '@jest/globals';
import { findDiagnosticCard, DIAGNOSTIC_CARD_TITLE_PREFIX } from '../../../../../src/domain/surface/canvas/presentation/nodes/diagnostic.js';
import { type CanvasDocument } from '../../../../../src/domain/surface/canvas/domain/CanvasNodeSchemas.js';

const DOCUMENT: CanvasDocument = {
  schemaVersion: '1.0.0',
  canvasId: 'canvas-test',
  title: 'Doc',
  nodes: [
    { id: 'ok-card', type: 'card', title: 'Healthy', body: 'Fine.' },
    {
      id: 'wrap',
      type: 'container',
      title: 'Group',
      layout: 'stack',
      children: [
        {
          id: 'bad-42',
          type: 'card',
          title: `${DIAGNOSTIC_CARD_TITLE_PREFIX} at document.body[1]`,
          body: 'Raw fragment failed validation.',
        },
      ],
    },
  ],
};

describe('findDiagnosticCard', () => {
  it('finds a nested diagnostic card by id', () => {
    const hit = findDiagnosticCard(DOCUMENT, 'bad-42');
    expect(hit).not.toBeNull();
    expect(hit?.id).toBe('bad-42');
    expect(hit?.body).toContain('Raw fragment');
  });

  it('returns null for a healthy card', () => {
    expect(findDiagnosticCard(DOCUMENT, 'ok-card')).toBeNull();
  });

  it('returns null for an unknown id', () => {
    expect(findDiagnosticCard(DOCUMENT, 'missing')).toBeNull();
  });

  it('returns null for a container id (never a diagnostic)', () => {
    expect(findDiagnosticCard(DOCUMENT, 'wrap')).toBeNull();
  });
});
