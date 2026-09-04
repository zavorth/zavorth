import { createMascotPose, type MascotGesture, type MascotMood, type MascotPose } from './mascot-pose.types.js';

export interface MascotAnimation {
  poseAt(timeSec: number, mood: MascotMood, gesture: MascotGesture, gestureStartSec: number): MascotPose;
}

const BLINK_PERIOD = 4.2;
const BLINK_DURATION = 0.16;
const GESTURE_DURATIONS: Record<Exclude<MascotGesture, 'none'>, number> = {
  wave: 1.2,
  hop: 0.9,
  celebrate: 1.8,
};

export function gestureDuration(gesture: MascotGesture): number {
  return gesture === 'none' ? 0 : GESTURE_DURATIONS[gesture];
}

function blinkOpenness(timeSec: number): number {
  const phase = timeSec % BLINK_PERIOD;
  if (phase < BLINK_DURATION) return phase / BLINK_DURATION;
  if (phase < BLINK_DURATION * 2) return 1 - (phase - BLINK_DURATION) / BLINK_DURATION;
  return 1;
}

function easeInOut(progress: number): number {
  const clamped = Math.min(1, Math.max(0, progress));
  return clamped * clamped * (3 - 2 * clamped);
}

function bell(progress: number): number {
  const clamped = Math.min(1, Math.max(0, progress));
  return Math.sin(clamped * Math.PI);
}

function gesturePose(gesture: MascotGesture, elapsed: number): Partial<MascotPose> {
  const duration = gestureDuration(gesture);
  if (gesture === 'none' || elapsed < 0 || elapsed > duration) return {};
  const progress = elapsed / duration;
  switch (gesture) {
    case 'wave':
      return { antennaWag: Math.sin(progress * Math.PI * 4), bounceY: -0.3 * bell(progress), eyeLookX: 0.6 * bell(progress) };
    case 'hop':
      return { bounceY: -0.8 * bell(progress), scalePulse: bell(progress), mouthOpen: 0.7 * bell(progress) };
    case 'celebrate':
      return {
        bounceY: -0.5 * Math.abs(Math.sin(progress * Math.PI * 3)),
        scalePulse: bell(progress),
        blush: 0.9,
        mouthOpen: 0.8 * bell(progress),
        glow: 0.6 + 0.4 * bell(progress),
      };
  }
}

function moodPose(mood: MascotMood, timeSec: number): Partial<MascotPose> {
  switch (mood) {
    case 'processing':
      return {
        orbitSpeed: 0.9,
        glow: 0.55 + 0.25 * Math.sin(timeSec * 6),
        eyeLookX: 0.5 * Math.sin(timeSec * 2.2),
        eyeLookY: 0.3 * Math.cos(timeSec * 1.7),
        bounceY: 0.08 * Math.sin(timeSec * 6),
      };
    case 'browsing':
      return {
        orbitSpeed: 0.55,
        eyeLookX: 0.8 * Math.sin(timeSec * 0.9),
        eyeLookY: 0.2 * Math.sin(timeSec * 1.3),
        antennaWag: 0.4 * Math.sin(timeSec * 3),
      };
    case 'approval-pending':
      return {
        orbitSpeed: 0.1,
        tilt: 0.45,
        blush: 0.7,
        glow: 0.7 + 0.3 * Math.sin(timeSec * 4),
        eyeOpen: 1,
      };
    case 'success':
      return { blush: 0.8, glow: 0.9, mouthOpen: 0.4, bounceY: -0.15, orbitSpeed: 0.4 };
    case 'idle':
    default:
      return {
        orbitSpeed: 0.25,
        glow: 0.3,
        bounceY: 0.05 * Math.sin(timeSec * 2),
        eyeLookX: 0.2 * Math.sin(timeSec * 0.5),
      };
  }
}

export class MascotAnimator implements MascotAnimation {
  public poseAt(timeSec: number, mood: MascotMood, gesture: MascotGesture, gestureStartSec: number): MascotPose {
    const time = Number.isFinite(timeSec) ? timeSec : 0;
    const base = moodPose(mood, time);
    const overlay = gesturePose(gesture, time - gestureStartSec);
    return createMascotPose({
      eyeOpen: blinkOpenness(time),
      orbitAngle: time * (base.orbitSpeed ?? 0.25) * Math.PI * 2,
      ...base,
      ...overlay,
    });
  }
}
