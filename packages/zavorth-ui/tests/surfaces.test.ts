import { describe, expect, it, vi } from 'vitest';
import { createHost } from '../src/host';
import {
  COMPANION_GEOMETRY,
  DOCK_GEOMETRY,
  FloatingSurfaceStateMachine,
  HUD_GEOMETRY,
  QUICK_ENTRY_GEOMETRY,
  WAKE_INDICATOR_GEOMETRY,
  computeCompanionPlacement,
  computeDockDimensions,
  computeQuickEntryPlacement,
  computeSentinelPlacement,
  computeWakeIndicatorPlacement,
  contrastRatio,
  createFloatingSurface,
  generateSkinFromColor,
  generateTransientSkinFromColor,
  hudTranscriptHeight,
  isValidOrbSkinShape,
  playSurfaceFeedbackCue,
  resolveSentinelGlowColor,
  resolveSentinelGlowOpacity,
  resolveViewGeometry,
} from '../src/surfaces';

describe('Floating Surfaces Domain (§15 F2)', () => {
  describe('FloatingSurfaceStateMachine', () => {
    it('initializes to hidden state by default', () => {
      const machine = new FloatingSurfaceStateMachine({
        id: 'test-island',
        surfaceType: 'island',
      });
      expect(machine.state).toBe('hidden');
      expect(machine.error).toBeNull();
    });

    it('executes full happy path lifecycle: hidden -> entering -> visible -> leaving -> hidden', () => {
      vi.useFakeTimers();
      const machine = new FloatingSurfaceStateMachine({
        id: 'test-hud',
        surfaceType: 'hud',
        enterDurationMs: 100,
        leaveDurationMs: 80,
      });

      const transitions: string[] = [];
      machine.subscribe((from, to) => {
        transitions.push(`${from}->${to}`);
      });

      machine.show();
      expect(machine.state).toBe('entering');

      vi.advanceTimersByTime(100);
      expect(machine.state).toBe('visible');

      machine.hide();
      expect(machine.state).toBe('leaving');

      vi.advanceTimersByTime(80);
      expect(machine.state).toBe('hidden');

      expect(transitions).toEqual([
        'hidden->entering',
        'entering->visible',
        'visible->leaving',
        'leaving->hidden',
      ]);
      vi.useRealTimers();
    });

    it('respects prefers-reduced-motion by bypassing transition timers immediately', () => {
      const machine = new FloatingSurfaceStateMachine({
        id: 'test-reduced',
        surfaceType: 'companion',
        reducedMotion: true,
      });

      expect(machine.reducedMotion).toBe(true);

      machine.show();
      expect(machine.state).toBe('visible');

      machine.hide();
      expect(machine.state).toBe('hidden');
    });

    it('transitions to error state on failure and recovers via reset and retry', () => {
      const machine = new FloatingSurfaceStateMachine({
        id: 'test-error',
        surfaceType: 'quick-entry',
        reducedMotion: true,
      });

      const testErr = new Error('Test surface fault');
      machine.fail(testErr);

      expect(machine.state).toBe('error');
      expect(machine.error).toBe(testErr);

      // Reset transitions back to hidden
      machine.reset();
      expect(machine.state).toBe('hidden');
      expect(machine.error).toBeNull();

      // Retry from error state transitions to entering/visible
      machine.fail(new Error('Another fault'));
      expect(machine.state).toBe('error');
      machine.retry();
      expect(machine.state).toBe('visible');
    });

    it('guards against invalid transition events', () => {
      const machine = new FloatingSurfaceStateMachine({
        id: 'test-guard',
        surfaceType: 'wake-indicator',
      });

      // Discard ENTERED when still hidden
      machine.dispatch({ type: 'ENTERED' });
      expect(machine.state).toBe('hidden');

      // Discard LEFT when still hidden
      machine.dispatch({ type: 'LEFT' });
      expect(machine.state).toBe('hidden');
    });
  });

  describe('createFloatingSurface via ZavorthHost (ADR-007)', () => {
    it('creates surface without BrowserWindow dependencies and coordinates with host window controller', () => {
      const openSpy = vi.fn().mockResolvedValue({ id: 'surf-1', ok: true });
      const closeSpy = vi.fn().mockResolvedValue(undefined);

      const host = createHost(
        {
          kind: 'desktop',
          floatingSurfaces: {
            openSurface: openSpy,
            closeSurface: closeSpy,
            updateGeometry: vi.fn().mockResolvedValue(undefined),
            setAlwaysOnTop: vi.fn().mockResolvedValue(undefined),
          },
        },
        {
          locale: 'en',
          themeMode: 'dark',
          themeSkinId: 'emerald',
          setThemeMode: vi.fn(),
          setThemeSkin: vi.fn(),
        },
      );

      const surface = createFloatingSurface(host, {
        id: 'surf-1',
        surfaceType: 'island',
        reducedMotion: true,
      });

      expect(surface.getState()).toBe('hidden');
      surface.show();

      expect(surface.getState()).toBe('visible');
      expect(openSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'surf-1',
          surfaceType: 'island',
          alwaysOnTop: true,
        }),
      );

      surface.hide();
      expect(surface.getState()).toBe('hidden');
      expect(closeSpy).toHaveBeenCalledWith('surf-1');

      surface.destroy();
    });
  });

  describe('Procedural Geometry Ported from Legacy', () => {
    it('calculates Island Dock dimensions and sentinel placements accurately', () => {
      const hiddenDims = computeDockDimensions('hidden', 'overview');
      expect(hiddenDims).toEqual({
        width: DOCK_GEOMETRY.COLLAPSED_SLOT_WIDTH,
        height: 0,
      });

      const compactDims = computeDockDimensions('compact', 'overview');
      expect(compactDims).toEqual({
        width: DOCK_GEOMETRY.COMPACT_STAGE_WIDTH,
        height: DOCK_GEOMETRY.COLLAPSED_SLOT_HEIGHT,
      });

      const expandedDims = computeDockDimensions('expanded', 'overview');
      expect(expandedDims.width).toBe(DOCK_GEOMETRY.EXPANDED_STAGE_WIDTH);
      expect(expandedDims.height).toBeGreaterThan(100);

      const placement = computeSentinelPlacement('compact', 'overview', compactDims.height);
      expect(placement.opacity).toBe(1);
      expect(placement.diameter).toBe(20);

      const spec = resolveViewGeometry('approval');
      expect(spec.height).toBe(184);
    });

    it('resolves Sentinel mood glow colors and opacities', () => {
      expect(resolveSentinelGlowColor('working')).toBe('#10B981');
      expect(resolveSentinelGlowColor('thinking')).toBe('#A78BFA');
      expect(resolveSentinelGlowColor('error')).toBe('#F4505E');

      expect(resolveSentinelGlowOpacity('working')).toBe(0.65);
      expect(resolveSentinelGlowOpacity('idle')).toBe(0.15);
      expect(resolveSentinelGlowOpacity('dizzy')).toBe(0);
    });

    it('calculates HUD transcript height dynamically', () => {
      // Empty transcript returns 0
      expect(
        hudTranscriptHeight({
          barHeight: 56,
          contentHeight: 0,
          viewportHeight: 500,
        }),
      ).toBe(0);

      // Populated transcript occupies available viewport
      expect(
        hudTranscriptHeight({
          barHeight: 56,
          contentHeight: 300,
          viewportHeight: 500,
        }),
      ).toBe(444);

      expect(HUD_GEOMETRY.width).toBe(440);
    });

    it('computes Companion, Quick Entry, and Wake Indicator geometry', () => {
      const viewport = { width: 1440, height: 900 };

      // Companion
      const compPlacement = computeCompanionPlacement('bottom-right', viewport, false);
      expect(compPlacement.width).toBe(COMPANION_GEOMETRY.EXPANDED_WIDTH);
      expect(compPlacement.height).toBe(COMPANION_GEOMETRY.EXPANDED_HEIGHT);
      expect(compPlacement.x).toBe(1440 - COMPANION_GEOMETRY.EXPANDED_WIDTH - 24);

      // Quick Entry
      const qePlacement = computeQuickEntryPlacement(viewport);
      expect(qePlacement.width).toBe(QUICK_ENTRY_GEOMETRY.width);
      expect(qePlacement.x).toBe(Math.round((1440 - QUICK_ENTRY_GEOMETRY.width) / 2));

      // Wake Indicator
      const wakePlacement = computeWakeIndicatorPlacement(viewport);
      expect(wakePlacement.width).toBe(WAKE_INDICATOR_GEOMETRY.width);
      expect(wakePlacement.y).toBe(900 - WAKE_INDICATOR_GEOMETRY.height - 32);
    });
  });

  describe('Procedural OKLCH Skin Generation', () => {
    it('generates deterministic OrbSkin from accent color with 4 gradient stops', () => {
      const skin = generateSkinFromColor('#10B981', 'Emerald Sentinel');
      expect(isValidOrbSkinShape(skin)).toBe(true);
      expect(skin.name).toBe('Emerald Sentinel');
      expect(skin.base).toHaveLength(4);
      expect(skin.glow).toBe('#10B981');
      expect(skin.slotBg).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(skin.rimLight).toMatch(/^#[0-9A-Fa-f]{6}$/);
    });

    it('generates transient skin profile for warm and cool hues', () => {
      const coolTransient = generateTransientSkinFromColor('#3B82F6');
      expect(isValidOrbSkinShape(coolTransient)).toBe(true);

      const warmTransient = generateTransientSkinFromColor('#EF4444');
      expect(isValidOrbSkinShape(warmTransient)).toBe(true);
    });

    it('handles fallbacks on malformed colors gracefully without throwing', () => {
      const fallbackSkin = generateSkinFromColor('not-a-color-literal');
      expect(isValidOrbSkinShape(fallbackSkin)).toBe(true);
      expect(fallbackSkin.glow).toBe('#10B981');
    });

    it('calculates relative luminance and contrast ratio', () => {
      const ratio = contrastRatio('#FFFFFF', '#000000');
      expect(ratio).toBeGreaterThan(20);
    });
  });

  describe('Audio Feedback Graceful Degradation', () => {
    it('executes audio cue without throwing in environment without WebAudio', () => {
      // In Node / Vitest without browser audio context, should cleanly degrade
      const result = playSurfaceFeedbackCue('wake');
      expect(typeof result).toBe('boolean');

      const mutedResult = playSurfaceFeedbackCue('wake', { muted: true });
      expect(mutedResult).toBe(false);
    });
  });
});
