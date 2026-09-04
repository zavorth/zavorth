import { createMemoryStoragePort } from '../../../apps/zavorth-control-vite-shell/src/shell/ports.js';
import { MascotAnimator, gestureDuration } from '../../../apps/zavorth-control-vite-shell/src/components/companion/mascot-animator.js';
import { createMascotPose } from '../../../apps/zavorth-control-vite-shell/src/components/companion/mascot-pose.types.js';
import { PetCompanionState, petStatusLabel } from '../../../apps/zavorth-control-vite-shell/src/components/companion/pet-companion.types.js';
import { toMermaidTheme } from '../../../apps/zavorth-control-vite-shell/src/components/markdown/diagram-renderer.port.js';

describe('mascot pose', () => {
  it('clamps out-of-range values', () => {
    const pose = createMascotPose({ eyeOpen: 5, eyeLookX: -9, glow: Number.NaN });
    expect(pose.eyeOpen).toBe(1);
    expect(pose.eyeLookX).toBe(-1);
    expect(pose.glow).toBe(0);
  });
});

describe('MascotAnimator', () => {
  it('is deterministic for the same inputs', () => {
    const animator = new MascotAnimator();
    const first = animator.poseAt(12.5, 'processing', 'none', 0);
    const second = animator.poseAt(12.5, 'processing', 'none', 0);
    expect(first).toEqual(second);
  });

  it('blinks and differentiates moods', () => {
    const animator = new MascotAnimator();
    const blink = animator.poseAt(0.05, 'idle', 'none', 0);
    expect(blink.eyeOpen).toBeLessThan(1);
    const processing = animator.poseAt(10, 'processing', 'none', 0);
    const idle = animator.poseAt(10, 'idle', 'none', 0);
    expect(processing.orbitSpeed).toBeGreaterThan(idle.orbitSpeed);
  });

  it('expires gestures after their duration', () => {
    const animator = new MascotAnimator();
    expect(gestureDuration('celebrate')).toBeGreaterThan(0);
    expect(gestureDuration('none')).toBe(0);
    const during = animator.poseAt(0.5, 'idle', 'celebrate', 0);
    const after = animator.poseAt(99, 'idle', 'celebrate', 0);
    expect(during.blush).toBeGreaterThan(after.blush);
  });
});

describe('PetCompanionState', () => {
  it('counts visits and greets once per load', () => {
    const storage = createMemoryStoragePort();
    const state = new PetCompanionState(storage, { readStatus: () => 'busy' });
    const first = state.load();
    expect(first.visits).toBe(1);
    expect(first.greetedThisLoad).toBe(false);
    expect(state.greet().greetedThisLoad).toBe(true);
    expect(state.refresh().status).toBe('busy');
    expect(new PetCompanionState(storage, { readStatus: () => 'idle' }).load().visits).toBe(2);
  });

  it('labels statuses', () => {
    expect(petStatusLabel('busy', 5)).toBe('Working with you');
    expect(petStatusLabel('offline', 5)).toBe('Resting');
    expect(petStatusLabel('idle', 1)).toContain('Hello');
  });
});

describe('diagram theme mapping', () => {
  it('maps shell tokens to mermaid theme', () => {
    const theme = toMermaidTheme({
      card: '#111', text: '#eee', muted: '#999', borderHover: '#333', accent: '#0fa', fontBody: 'sans', dark: true,
    });
    expect(theme).toMatchObject({ dark: true, background: '#111', foreground: '#eee', accent: '#0fa' });
  });
});
