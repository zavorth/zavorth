/**
 * Deterministic mascot motion state machine (OpenClaw animator pattern).
 *
 * Seeded RNG drives blink/double-blink, gaze wander, and per-mood periodic
 * gestures on top of mood base poses, with entrance gestures on mood change.
 * Times are seconds; the same seed and clock always yield the same pose.
 */

import {
  clampMascotPose,
  createMascotPose,
  type MascotGestureId,
  type MascotMoodDefinition,
  type MascotMoodId,
  type MascotPose,
} from './mascot-pose.ts';

const TAU = Math.PI * 2;
const BLINK_DURATION = 0.16;
const BASE_SEED = 0x9e37_79b9_7f4a_7c15n;
const XORSHIFT_MULTIPLIER = 2_685_821_657_736_338_717n;
const MASK_64 = (1n << 64n) - 1n;

const clamp = (value: number, min = 0, max = 1): number => Math.min(Math.max(value, min), max);
const cycle = (time: number, period: number): number => {
  const phase = (time / period) % 1;
  return phase < 0 ? phase + 1 : phase;
};
const easeInOut = (t: number): number => {
  const c = clamp(t);
  return c * c * (3 - 2 * c);
};
const bell = (t: number): number => easeInOut(t < 0.5 ? t * 2 : (1 - t) * 2);
const plateau = (t: number, attack: number, release: number): number => {
  const c = clamp(t);
  if (c < attack) return easeInOut(c / attack);
  if (c > release) return easeInOut((1 - c) / (1 - release));
  return 1;
};

class SeededGenerator {
  private state: bigint;
  constructor(seed: bigint | number) {
    const normalized = BigInt.asUintN(64, BigInt(seed));
    this.state = normalized === 0n ? BASE_SEED : normalized;
  }
  next(): bigint {
    this.state ^= this.state >> 12n;
    this.state = BigInt.asUintN(64, this.state);
    this.state ^= this.state << 25n;
    this.state = BigInt.asUintN(64, this.state);
    this.state ^= this.state >> 27n;
    this.state = BigInt.asUintN(64, this.state);
    return (this.state * XORSHIFT_MULTIPLIER) & MASK_64;
  }
  unit(): number {
    return Number(this.next() >> 11n) / 9_007_199_254_740_992;
  }
}

const GESTURE_DURATIONS: Partial<Record<MascotGestureId, number>> = {
  wave: 1.5,
  hop: 0.9,
  celebrate: 2.2,
  nod: 0.6,
  shake: 1.8,
  alert: 1.2,
};

const DEFAULT_MOODS: ReadonlyArray<MascotMoodDefinition> = [
  {
    id: 'idle',
    basePose: (time) => ({
      bounceY: -0.16 * (1 - Math.cos(TAU * cycle(time, 4))),
      orbitSpeed: 0.25,
      glow: 0.35 + 0.08 * Math.sin(TAU * cycle(time, 6)),
      eyeLookX: 0.25 * Math.sin(TAU * cycle(time, 5)),
      eyeLookY: 0.06 * Math.sin(TAU * cycle(time, 3.7)),
      antennaWag: 0.3 * Math.sin(TAU * cycle(time, 2.6)),
    }),
    periodicGesture: { gesture: 'nod', minSec: 14, maxSec: 28 },
  },
  {
    id: 'processing',
    basePose: (time) => ({
      glow: 0.7 + 0.3 * Math.sin(TAU * cycle(time, 0.8)),
      orbitSpeed: 0.85,
      bounceY: 0.1 * Math.sin(TAU * cycle(time, 1.2)),
      eyeLookX: 0.5 * Math.sin(TAU * cycle(time, 2.2)),
      eyeLookY: 0.25 * Math.cos(TAU * cycle(time, 1.7)),
      antennaWag: 0.75 * Math.sin(TAU * cycle(time, 0.9)),
      leftArmRaise: 0.12 + 0.08 * Math.sin(TAU * cycle(time, 0.35)),
      rightArmRaise: 0.12 + 0.08 * Math.sin(TAU * cycle(time, 0.35) + 1.1),
      tilt: 0.1 * Math.sin(TAU * cycle(time, 1.6)),
    }),
    entranceGesture: 'alert',
    periodicGesture: { gesture: 'shake', minSec: 11, maxSec: 20 },
  },
  {
    id: 'browsing',
    basePose: (time) => ({
      orbitSpeed: 0.55,
      eyeLookX: 0.85 * Math.sin(TAU * cycle(time, 0.9)),
      eyeLookY: 0.15 * Math.sin(TAU * cycle(time, 1.3)),
      antennaWag: 0.5 * Math.sin(TAU * cycle(time, 3)),
      glow: 0.45 + 0.1 * Math.sin(TAU * cycle(time, 4)),
    }),
    periodicGesture: { gesture: 'nod', minSec: 18, maxSec: 36 },
  },
  {
    id: 'approval-pending',
    basePose: (time) => ({
      tilt: 0.35 + 0.05 * Math.sin(TAU * cycle(time, 2)),
      blush: 0.75,
      glow: 0.75 + 0.2 * Math.sin(TAU * cycle(time, 4)),
      eyeOpen: 1,
      attentionPulse: 0.9 + 0.1 * Math.sin(TAU * cycle(time, 3)),
      antennaWag: 0.25 * Math.sin(TAU * cycle(time, 5)),
      leftArmRaise: 0.15,
      rightArmRaise: 0.15,
    }),
    entranceGesture: 'alert',
    periodicGesture: { gesture: 'shake', minSec: 7, maxSec: 12 },
  },
  {
    id: 'success',
    basePose: (time) => ({
      blush: 0.85,
      glow: 0.95,
      mouthOpen: 0.4,
      bounceY: -0.5 * Math.abs(Math.sin(TAU * cycle(time, 0.9))),
      orbitSpeed: 0.4,
      scalePulse: 0.3 + 0.1 * Math.sin(TAU * cycle(time, 2)),
      leftArmRaise: 0.85 + 0.15 * Math.sin(TAU * cycle(time, 1.3)),
      rightArmRaise: 0.85 + 0.15 * Math.sin(TAU * cycle(time, 1.3) + 0.9),
      eyeOpen: 0.55,
      antennaWag: 0.55 * Math.sin(TAU * cycle(time, 1.1)),
    }),
    entranceGesture: 'celebrate',
    periodicGesture: { gesture: 'celebrate', minSec: 16, maxSec: 24 },
  },
  {
    id: 'greeting',
    basePose: (time) => ({
      blush: 0.7,
      mouthOpen: 0.25,
      glow: 0.65,
      bounceY: -0.08 * (1 - Math.cos(TAU * cycle(time, 3.5))),
      orbitSpeed: 0.4,
      antennaWag: 0.35 * Math.sin(TAU * cycle(time, 4)),
      rightArmRaise: 0.55 + 0.45 * Math.sin(TAU * cycle(time, 1.4)),
    }),
    entranceGesture: 'wave',
  },
  {
    id: 'listening',
    basePose: (time) => ({
      eyeOpen: 1,
      eyeLookY: -0.35,
      glow: 0.6 + 0.15 * Math.sin(TAU * cycle(time, 2)),
      orbitSpeed: 0.35,
      bounceY: -0.06 * (1 - Math.cos(TAU * cycle(time, 3))),
      attentionPulse: 0.55 + 0.25 * Math.sin(TAU * cycle(time, 2.5)),
      tilt: 0.15,
    }),
    periodicGesture: { gesture: 'nod', minSec: 8, maxSec: 16 },
  },
  {
    id: 'error',
    basePose: (time) => ({
      eyeOpen: 0.45,
      eyeLookY: 0.35 + 0.1 * Math.sin(TAU * cycle(time, 4)),
      tilt: -0.3,
      glow: 0.2,
      bounceY: 0.06 * Math.sin(TAU * cycle(time, 5)),
      leftArmRaise: 0.05,
      rightArmRaise: 0.05,
    }),
    periodicGesture: { gesture: 'shake', minSec: 6, maxSec: 14 },
  },
];

type MutableMascotPose = { -readonly [K in keyof MascotPose]: MascotPose[K] };

export class MascotAnimator {
  private readonly rng: SeededGenerator;
  private readonly moods: Map<MascotMoodId, MascotMoodDefinition> = new Map();
  private currentMoodId: MascotMoodId = 'idle';
  private startSec: number | null = null;
  private lastPoseSec = 0;
  private activeGesture: MascotGestureId = 'none';
  private activeGestureStartSec = 0;
  private pendingGesture: MascotGestureId | null = null;
  private pendingGestureAtSec = 0;
  private nextBlinkSec = 0;
  private pendingDoubleBlink = false;
  private blinkStarts: Array<number> = [];
  private nextLookAroundSec = 0;
  private lookHoldUntilSec = 0;
  private lookTarget = { x: 0, y: 0 };
  private currentLook = { x: 0, y: 0 };
  private nextPeriodicGestureSec = 0;

  constructor(seed: bigint | number = BigInt(Date.now())) {
    this.rng = new SeededGenerator(seed);
    for (const mood of DEFAULT_MOODS) {
      this.moods.set(mood.id, mood);
    }
  }

  registerMood(definition: MascotMoodDefinition): void {
    this.moods.set(definition.id, definition);
  }

  setMood(moodId: MascotMoodId, nowSec: number): void {
    if (moodId === this.currentMoodId) {
      return;
    }
    this.currentMoodId = moodId;
    this.activeGesture = 'none';
    this.pendingGesture = null;
    const definition = this.moods.get(moodId);
    if (!definition) {
      return;
    }
    if (definition.entranceGesture) {
      this.startGesture(definition.entranceGesture, nowSec);
    }
    this.scheduleNextPeriodic(nowSec, definition);
  }

  poseAt(nowSec: number): MascotPose {
    if (this.startSec === null) {
      this.startSec = nowSec;
      this.lastPoseSec = nowSec;
      this.nextBlinkSec = nowSec + this.random(0.8, 2.4);
      this.nextLookAroundSec = nowSec + this.random(1.5, 4);
      const initial = this.moods.get(this.currentMoodId);
      if (initial?.periodicGesture) {
        this.scheduleNextPeriodic(nowSec, initial);
      }
    }
    const dt = clamp(nowSec - this.lastPoseSec, 0, 0.1);
    this.lastPoseSec = nowSec;
    this.advanceSchedules(nowSec);
    const pose = this.composePose(nowSec);
    this.applyLookDrift(pose, dt);
    this.applyBlink(pose, nowSec);
    return clampMascotPose(pose);
  }

  private composePose(nowSec: number): MutableMascotPose {
    const definition = this.moods.get(this.currentMoodId);
    const base = createMascotPose(definition?.basePose(nowSec) ?? {}) as MutableMascotPose;
    if (this.activeGesture !== 'none') {
      const duration = GESTURE_DURATIONS[this.activeGesture] ?? 0;
      const progress = clamp((nowSec - this.activeGestureStartSec) / duration);
      if (progress >= 1) {
        this.activeGesture = 'none';
      } else {
        this.applyGesture(this.activeGesture, base, progress);
      }
    }
    return base;
  }

  private applyGesture(gesture: MascotGestureId, pose: MutableMascotPose, progress: number): void {
    switch (gesture) {
      case 'wave': {
        const raised = plateau(progress, 0.18, 0.82);
        const wag = Math.sin(progress * 4 * Math.PI);
        pose.antennaWag += raised * (0.4 + 0.3 * wag);
        pose.bounceY += -0.25 * bell(progress);
        pose.eyeLookX += 0.6 * bell(progress);
        pose.blush = Math.max(pose.blush, 0.4 * raised);
        pose.rightArmRaise = Math.max(pose.rightArmRaise, raised * (0.75 + 0.25 * wag));
        break;
      }
      case 'hop': {
        const air = bell(clamp((progress - 0.2) / 0.6));
        pose.bounceY += -0.7 * air;
        pose.scalePulse += 0.2 * air;
        pose.mouthOpen = Math.max(pose.mouthOpen, 0.5 * air);
        break;
      }
      case 'celebrate': {
        const envelope = plateau(progress, 0.1, 0.85);
        const hops = Math.abs(Math.sin(progress * 3 * Math.PI));
        pose.bounceY += -0.6 * hops * envelope;
        pose.scalePulse += 0.3 * hops * envelope;
        pose.glow = Math.max(pose.glow, 0.9 * envelope);
        pose.blush = Math.max(pose.blush, 0.9 * envelope);
        pose.mouthOpen = Math.max(pose.mouthOpen, 0.6 * bell(progress));
        pose.leftArmRaise = Math.max(pose.leftArmRaise, envelope * (0.8 + 0.2 * Math.sin(progress * 6 * Math.PI)));
        pose.rightArmRaise = Math.max(pose.rightArmRaise, envelope * (0.8 + 0.2 * Math.sin(progress * 6 * Math.PI + 1.2)));
        break;
      }
      case 'nod': {
        const nod = bell(clamp(progress / 0.7));
        pose.bounceY += -0.15 * nod;
        pose.eyeLookY += 0.3 * nod;
        break;
      }
      case 'shake': {
        const shake = Math.sin(progress * 3 * Math.PI) * bell(progress);
        pose.tilt += 0.2 * shake;
        pose.antennaWag += 0.5 * shake;
        pose.blush = Math.max(pose.blush, 0.3 * bell(progress));
        break;
      }
      case 'alert': {
        const alert = bell(progress);
        pose.attentionPulse = Math.max(pose.attentionPulse, alert);
        pose.eyeLookY = Math.min(pose.eyeLookY + 0.3 * alert, 1);
        pose.glow = Math.max(pose.glow, 0.9 * alert);
        break;
      }
      default:
        break;
    }
  }

  private applyBlink(pose: MutableMascotPose, nowSec: number): void {
    for (const start of this.blinkStarts) {
      const progress = (nowSec - start) / BLINK_DURATION;
      if (progress < 0 || progress > 1) continue;
      const closure = bell(progress);
      pose.eyeOpen = Math.min(pose.eyeOpen, 1 - closure);
    }
  }

  private applyLookDrift(pose: MutableMascotPose, dtSec: number): void {
    const definition = this.moods.get(this.currentMoodId);
    const override = definition?.gazeOverride?.(this.lastPoseSec);
    const target = override ?? this.lookTarget;
    const blend = 1 - Math.exp(-dtSec * 9);
    this.currentLook.x += (target.x - this.currentLook.x) * blend;
    this.currentLook.y += (target.y - this.currentLook.y) * blend;
    pose.gaze = { x: this.currentLook.x, y: this.currentLook.y };
  }

  private advanceSchedules(nowSec: number): void {
    if (nowSec >= this.nextBlinkSec) {
      this.blinkStarts.push(nowSec);
      if (this.pendingDoubleBlink) {
        this.pendingDoubleBlink = false;
        this.nextBlinkSec = nowSec + this.blinkInterval();
      } else if (this.rng.unit() < 0.14) {
        this.pendingDoubleBlink = true;
        this.nextBlinkSec = nowSec + 0.34;
      } else {
        this.nextBlinkSec = nowSec + this.blinkInterval();
      }
    }
    this.blinkStarts = this.blinkStarts.filter((start) => nowSec - start <= BLINK_DURATION);

    if (nowSec >= this.nextLookAroundSec) {
      this.lookTarget = this.randomLookTarget();
      this.lookHoldUntilSec = nowSec + this.random(0.7, 1.9);
      this.nextLookAroundSec = this.lookHoldUntilSec + this.random(1.5, 4);
    } else if (nowSec >= this.lookHoldUntilSec) {
      this.lookTarget = { x: 0, y: 0 };
    }

    const definition = this.moods.get(this.currentMoodId);
    if (definition?.periodicGesture && nowSec >= this.nextPeriodicGestureSec && this.activeGesture === 'none') {
      this.startGesture(definition.periodicGesture.gesture, nowSec);
      this.scheduleNextPeriodic(nowSec, definition);
    }

    if (this.pendingGesture && nowSec >= this.pendingGestureAtSec && this.activeGesture === 'none') {
      const pending = this.pendingGesture;
      this.pendingGesture = null;
      this.startGesture(pending, nowSec);
    }
  }

  private startGesture(gesture: MascotGestureId, nowSec: number): void {
    this.activeGesture = gesture;
    this.activeGestureStartSec = nowSec;
  }

  private scheduleNextPeriodic(nowSec: number, definition: MascotMoodDefinition): void {
    if (!definition.periodicGesture) {
      return;
    }
    const { minSec, maxSec } = definition.periodicGesture;
    this.nextPeriodicGestureSec = nowSec + this.random(minSec, maxSec);
  }

  private blinkInterval(): number {
    return this.currentMoodId === 'listening' ? this.random(1.8, 4) : this.random(2.2, 5.5);
  }

  private randomLookTarget(): { x: number; y: number } {
    const magnitude = this.random(0.4, 1);
    const angle = this.random(0, TAU);
    return { x: Math.cos(angle) * magnitude, y: Math.sin(angle) * magnitude * 0.6 };
  }

  private random(min: number, max: number): number {
    return min + (max - min) * this.rng.unit();
  }
}

export function buildDefaultMascotAnimator(): MascotAnimator {
  return new MascotAnimator();
}
