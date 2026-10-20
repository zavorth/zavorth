/**
 * ZavorthGhostCursorActionLabels tests — total label parametrization for
 * the ghost cursor presence indicator. Every user-visible operational
 * string in ZavorthGhostCursor is routed through
 * resolveGhostCursorActionLabel, so these tests pin:
 * (1) the internal EN defaults for every label key,
 * (2) override precedence (host Locales pipeline wins per key, others
 *     untouched),
 * (3) the rendered component output (node env, renderToStaticMarkup).
 *
 * ts-jest transforms the gateway TSX fine in the node environment — the
 * component module scope touches no DOM API at import time, and
 * framer-motion renders under renderToStaticMarkup (SSR-safe), so the
 * static render assertions below run for real.
 */

import { describe, expect, it } from '@jest/globals';
import { createElement } from 'react';
import {
  ZavorthGhostCursor,
  resolveGhostCursorActionLabel,
  type GhostCursorAction,
  type GhostCursorActionLabelKey,
  type ZavorthGhostCursorState,
} from '../../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthGhostCursor.js';
import { renderStatic } from '../../../domain/surface/canvas/presentation/renderHelper.js';

/** Full defaults/override table — covers every GhostCursorActionLabelKey. */
const EXPECTED_EN_DEFAULTS: Readonly<Record<GhostCursorActionLabelKey, string>> = {
  'resolving-node': 'Resolving AST node',
  'calculating-mutation': 'Calculating mutation',
  'synchronizing-tree': 'Syncing CRDT tree',
  'inspecting': 'Inspecting',
  'inspecting-element': 'Inspecting element',
  'applying-patch': 'Applying patch',
  'optimizing-contrast': 'Optimizing WCAG contrast',
  'reviewing-structure': 'Reviewing structure',
  'rollback': 'Revert change',
  'rollback-title': 'Revert intervention',
};

const ALL_KEYS = Object.keys(EXPECTED_EN_DEFAULTS) as GhostCursorActionLabelKey[];

describe('resolveGhostCursorActionLabel', () => {
  it('returns the internal EN default for every label key', () => {
    for (const key of ALL_KEYS) {
      expect(resolveGhostCursorActionLabel(key)).toBe(EXPECTED_EN_DEFAULTS[key]);
    }
  });

  it('returns EN defaults when an empty override map is supplied', () => {
    for (const key of ALL_KEYS) {
      expect(resolveGhostCursorActionLabel(key, {})).toBe(EXPECTED_EN_DEFAULTS[key]);
    }
  });

  it('lets an override replace exactly one label while every other key keeps its EN default', () => {
    for (const key of ALL_KEYS) {
      const overrides: Partial<Record<GhostCursorActionLabelKey, string>> = {
        [key]: `custom-${key}`,
      };
      expect(resolveGhostCursorActionLabel(key, overrides)).toBe(`custom-${key}`);
      for (const other of ALL_KEYS) {
        if (other === key) continue;
        expect(resolveGhostCursorActionLabel(other, overrides)).toBe(EXPECTED_EN_DEFAULTS[other]);
      }
    }
  });

  it('keeps the resolver pure: repeated calls with the same input return the same value', () => {
    const overrides: Partial<Record<GhostCursorActionLabelKey, string>> = {
      'rollback-title': 'Desfazer intervenção',
    };
    const first = resolveGhostCursorActionLabel('rollback-title', overrides);
    const second = resolveGhostCursorActionLabel('rollback-title', overrides);
    expect(first).toBe('Desfazer intervenção');
    expect(second).toBe(first);
  });
});

describe('ZavorthGhostCursor rendered labels', () => {
  const renderGhostCursor = (
    state: ZavorthGhostCursorState,
    actionLabels?: Partial<Record<GhostCursorActionLabelKey, string>>,
    onRollback?: () => void,
  ): string =>
    renderStatic(
      createElement(ZavorthGhostCursor, {
        state,
        ...(actionLabels ? { actionLabels } : {}),
        ...(onRollback ? { onRollback } : {}),
      }),
    );

  it.each<[GhostCursorAction, string]>([
    ['resolving-node', 'Resolving AST node'],
    ['calculating-mutation', 'Calculating mutation'],
    ['synchronizing-tree', 'Syncing CRDT tree'],
    ['clicking', 'Applying patch'],
    ['generating', 'Optimizing WCAG contrast'],
    ['pointing', 'Reviewing structure'],
  ])('renders the EN stage label for action %s', (action, expected) => {
    const html = renderGhostCursor({ visible: true, x: 10, y: 20, action });
    expect(html).toContain(expected);
    expect(html).toContain(`data-action="${action}"`);
  });

  it('renders the target-less inspecting variant through the inspecting-element label', () => {
    const html = renderGhostCursor({ visible: true, x: 10, y: 20, action: 'inspecting' });
    expect(html).toContain('Inspecting element');
  });

  it('renders the inspecting variant with the target element id bracketed', () => {
    const html = renderGhostCursor({
      visible: true,
      x: 10,
      y: 20,
      action: 'inspecting',
      targetElementId: 'n_hero',
    });
    expect(html).toContain('Inspecting [n_hero]');
  });

  it('prefers a state-provided message over any stage label', () => {
    const html = renderGhostCursor({
      visible: true,
      x: 10,
      y: 20,
      action: 'resolving-node',
      message: 'Custom operator message',
    });
    expect(html).toContain('Custom operator message');
    expect(html).not.toContain('Resolving AST node');
  });

  it('renders the rollback button label, title and aria from the rollback keys', () => {
    const html = renderGhostCursor(
      { visible: true, x: 10, y: 20, action: 'synchronizing-tree', diffHash: 'a1b2c3d' },
      undefined,
      () => undefined,
    );
    expect(html).toContain('Revert change (a1b2c3d)');
    expect(html).toContain('title="Revert intervention a1b2c3d"');
    expect(html).toContain('aria-label="Revert intervention a1b2c3d"');
  });

  it('renders every overridden label instead of the EN defaults', () => {
    const actionLabels: Partial<Record<GhostCursorActionLabelKey, string>> = {
      'resolving-node': 'Resolvendo nó AST',
      'calculating-mutation': 'Calculando mutação',
      'synchronizing-tree': 'Sincronizando árvore CRDT',
      'inspecting': 'Inspecionando',
      'inspecting-element': 'Inspecionando elemento',
      'applying-patch': 'Aplicando patch',
      'optimizing-contrast': 'Otimizando contraste WCAG',
      'reviewing-structure': 'Revisando estrutura',
      'rollback': 'Desfazer alteração',
      'rollback-title': 'Desfazer intervenção',
    };
    const perAction: Array<[GhostCursorAction, string]> = [
      ['resolving-node', 'Resolvendo nó AST'],
      ['calculating-mutation', 'Calculando mutação'],
      ['synchronizing-tree', 'Sincronizando árvore CRDT'],
      ['clicking', 'Aplicando patch'],
      ['generating', 'Otimizando contraste WCAG'],
      ['pointing', 'Revisando estrutura'],
    ];
    for (const [action, expected] of perAction) {
      expect(
        renderGhostCursor({ visible: true, x: 10, y: 20, action }, actionLabels),
      ).toContain(expected);
    }
    expect(
      renderGhostCursor(
        { visible: true, x: 10, y: 20, action: 'inspecting', targetElementId: 'n_hero' },
        actionLabels,
      ),
    ).toContain('Inspecionando [n_hero]');
    expect(
      renderGhostCursor({ visible: true, x: 10, y: 20, action: 'inspecting' }, actionLabels),
    ).toContain('Inspecionando elemento');
    const rollbackHtml = renderGhostCursor(
      { visible: true, x: 10, y: 20, action: 'synchronizing-tree', diffHash: 'a1b2c3d' },
      actionLabels,
      () => undefined,
    );
    expect(rollbackHtml).toContain('Desfazer alteração (a1b2c3d)');
    expect(rollbackHtml).toContain('title="Desfazer intervenção a1b2c3d"');
    expect(rollbackHtml).toContain('aria-label="Desfazer intervenção a1b2c3d"');
  });

  it('renders nothing when the cursor is not visible', () => {
    const html = renderGhostCursor({ visible: false, x: 10, y: 20, action: 'resolving-node' });
    expect(html).toBe('');
  });
});
