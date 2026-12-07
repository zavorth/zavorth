import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import {
  SwarmLiveCaret,
  SwarmOverlayEngine,
  classifyElementRole,
  computeKineticTilt,
  computeOrganicControlPoint,
  easeOutCubic,
  easeOutQuart,
  evaluateQuadraticBezier,
} from '@zavorth/ui';

describe('DDD SwarmMotion Engine — Bezier Physics, Classifier, Overlay & Live Caret', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    container?.remove();
    container = null;
  });

  it('computes organic quadratic Bezier physics and clamps kinetic tilt', () => {
    expect(easeOutQuart(0)).toBe(0);
    expect(easeOutQuart(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 5);

    const start = { x: 0, y: 0 };
    const end = { x: 200, y: 100 };
    const ctrl = computeOrganicControlPoint(start, end);
    const p0 = evaluateQuadraticBezier(start, ctrl, end, 0);
    const p1 = evaluateQuadraticBezier(start, ctrl, end, 1);
    expect(p0).toEqual(start);
    expect(p1).toEqual(end);

    expect(computeKineticTilt(100)).toBe(8);
    expect(computeKineticTilt(-100)).toBe(-8);
  });

  it('classifies HTML element tags into semantic swarm categories', () => {
    expect(classifyElementRole('h1')).toBe('copy');
    expect(classifyElementRole('button')).toBe('ui');
    expect(classifyElementRole('svg')).toBe('visual');
    expect(classifyElementRole('pre')).toBe('code');
    expect(classifyElementRole('section')).toBe('layout');
  });

  it('mounts SwarmOverlayEngine with pointer-events-none overlay and cleans up on destroy', () => {
    const viewport = document.createElement('div');
    document.body.appendChild(viewport);

    const engine = new SwarmOverlayEngine(viewport, {
      reducedMotion: true,
      agents: [
        { id: 'a1', name: 'Layout', role: 'grid', color: '#3b82f6', categories: ['layout'] },
      ],
    });

    expect(viewport.querySelector('.zv-swarm-overlay')).toBeTruthy();
    expect(viewport.querySelectorAll('.zv-swarm-cursor')).toHaveLength(1);

    engine.destroy();
    expect(engine.isDestroyed).toBe(true);
    expect(viewport.querySelector('.zv-swarm-overlay')).toBeNull();
    viewport.remove();
  });

  it('renders SwarmLiveCaret with real agent name and color', () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(<SwarmLiveCaret agentName="Engenheiro" color="#10b981" />);
    });
    const caret = container.querySelector('[data-testid="swarm-live-caret"]');
    expect(caret).toBeTruthy();
    expect(caret?.textContent).toContain('Engenheiro');
  });
});
