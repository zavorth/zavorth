import {
  MascotAnimator,
} from '../../../apps/zavorth-control-vite-shell/src/components/companion/mascot-motion.js';
import { createMascotPose } from '../../../apps/zavorth-control-vite-shell/src/components/companion/mascot-pose.js';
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
  it('is deterministic for the same seed and timeline', () => {
    const first = new MascotAnimator(42);
    const second = new MascotAnimator(42);
    first.setMood('processing', 0);
    second.setMood('processing', 0);
    expect(first.poseAt(12.5)).toEqual(second.poseAt(12.5));
  });

  it('differentiates moods', () => {
    const thinking = new MascotAnimator(7);
    thinking.setMood('thinking', 0);
    const idle = new MascotAnimator(7);
    idle.setMood('idle', 0);
    // Mood definitions drive distinct pose characteristics.
    expect(thinking.poseAt(5)).not.toEqual(idle.poseAt(5));
  });

  it('applies and expires gestures', () => {
    const animator = new MascotAnimator(3);
    animator.setMood('idle', 0);
    const calm = animator.poseAt(1);
    animator.startGesture('celebrate', 1.05);
    const during = animator.poseAt(1.6);
    const after = animator.poseAt(30);
    expect(during.glow).toBeGreaterThan(calm.glow);
    expect(after).toEqual(expect.objectContaining({ glow: expect.any(Number) }));
    expect(Math.abs(after.glow - calm.glow)).toBeLessThan(Math.abs(during.glow - calm.glow));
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
