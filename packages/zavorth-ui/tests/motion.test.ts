import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  ZAVORTH_MOTION_ATTRIBUTE,
  motionStateAttributes,
  prefersReducedMotion,
} from '../src/motion';

describe('motion state', () => {
  it('omits the attribute for the steady state', () => {
    expect(motionStateAttributes('steady')).toEqual({});
  });

  it('publishes the animating state', () => {
    expect(motionStateAttributes('animating')).toEqual({ [ZAVORTH_MOTION_ATTRIBUTE]: 'animating' });
  });

  it('publishes the dragging state', () => {
    expect(motionStateAttributes('dragging')).toEqual({ [ZAVORTH_MOTION_ATTRIBUTE]: 'dragging' });
  });
});

describe('reduced motion', () => {
  it('reports the operating system preference', () => {
    const matchMedia = vi.fn().mockReturnValue({ matches: true });
    vi.stubGlobal('matchMedia', matchMedia);
    expect(prefersReducedMotion()).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
    vi.unstubAllGlobals();
  });

  it('does not disable animation when the host cannot answer', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(prefersReducedMotion()).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe('motion v2 keyframe catalog and utility classes', () => {
  const motionCssPath = path.resolve(__dirname, '../src/motion/motion.css');
  const css = fs.readFileSync(motionCssPath, 'utf8');

  const EXPECTED_KEYFRAMES = [
    'zv-fade-enter',
    'zv-menu-enter',
    'zv-menu-exit',
    'zv-card-enter',
    'zv-pulse-soft',
    'zv-particle-rise',
    'zv-particle-sway',
    'zv-particle-pop',
    'zv-particle-flash',
    'zv-arc-border',
    'zv-code-card-stream-enter',
    'zv-code-card-stream-glow',
    'zv-intro-caret',
    'zv-intro-dot',
    'zv-intro-float-a',
    'zv-intro-float-b',
    'zv-intro-float-c',
    'zv-intro-hover-a',
    'zv-intro-hover-b',
    'zv-pet-egg-wobble',
    'zv-pet-egg-glow',
    'zv-pet-egg-shadow',
    'zv-pet-reveal-pop',
    'zv-progress-slide',
    'zv-reaction-pop',
    'zv-setting-field-flash',
    'zv-thread-jump-in',
    'zv-thread-jump-out',
    'zv-timeline-loading',
    'zv-tooltip-exit',
    'zv-tour-pop-in',
    'zv-tour-pop-next',
    'zv-tour-arc-spin',
    'zv-kanban-arc-spin',
    'zv-voice-bar-pulse',
    'zv-wake-indicator-breathe',
    'zv-tip-outline-pulse',
    'zv-dock-pulse',
    'zv-dock-shimmer',
    'zv-dock-typing',
    'zv-glyph-spinner-advance',
    'zv-hover-marquee',
  ];

  it('declares all expected @keyframes', () => {
    for (const keyframe of EXPECTED_KEYFRAMES) {
      expect(css).toContain(`@keyframes ${keyframe}`);
    }
  });

  it('declares utility classes for the full legacy animation catalog', () => {
    const utilityCatalog = EXPECTED_KEYFRAMES
      .filter((name) => !['zv-fade-enter', 'zv-menu-enter', 'zv-menu-exit', 'zv-card-enter', 'zv-pulse-soft'].includes(name))
      .map((name) => name.replace(/^zv-/, 'zv-anim-'));

    for (const utility of utilityCatalog) {
      expect(css).toContain(`.${utility}`);
    }
  });

  it('declares reduced-motion overrides for animations and transitions', () => {
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('animation-duration: 0.001ms !important');
    expect(css).toContain('.zv-anim-particle-rise');
    expect(css).toContain('animation: none !important');
  });
});
