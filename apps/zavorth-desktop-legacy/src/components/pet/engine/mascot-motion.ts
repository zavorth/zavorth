/**
 * Vendored copy of mascot-motion.ts from apps/zavorth-control-vite-shell/src/components/companion
 * (source of truth). Keep pose/motion/geometry changes in sync between both apps.
 */
/**
 * Deterministic mascot motion state machine (OpenClaw animator pattern).
 *
 * Seeded RNG drives blink/double-blink, gaze wander, and per-mood periodic
 * gestures on top of mood base poses, with entrance gestures on mood change
 * and 200ms pose blending between moods. Times are seconds; the same seed
 * and clock always yield the same pose.
 */

import {
  clampMascotPose,
  createMascotPose,
  lerpMascotPose,
  type MascotGestureId,
  type MascotMoodDefinition,
  type MascotMoodId,
  type MascotPose,
} from './mascot-pose';

const TAU = Math.PI * 2;
const BLINK_DURATION = 0.15;
const MOOD_BLEND_SEC = 0.2;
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
const easeOutCubic = (t: number): number => {
  const c = clamp(t, 0, 1) - 1;
  return c * c * c + 1;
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
  wave: 1.4,
  hop: 0.75,
  celebrate: 2.0,
  nod: 0.6,
  shake: 1.5,
  shrug: 1.4,
  eureka: 1.1,
  alert: 0.9,
};

const DEFAULT_MOODS: ReadonlyArray<MascotMoodDefinition> = [
  {
    id: 'idle',
    basePose: (time) => ({
      bounceY: -0.05 * (1 - Math.cos(TAU * cycle(time, 3.8))),
      tilt: 0.015 * Math.sin(TAU * cycle(time, 7.0)),
      antennaWag: 0.1 * Math.sin(TAU * cycle(time, 3.8)),
      leftArmRaise: 0.02,
      rightArmRaise: 0.02,
      eyeOpen: 1,
      glow: 0.28 + 0.06 * Math.sin(TAU * cycle(time, 3.8)),
      propPhase: cycle(time, 4.0),
    }),
    periodicGesture: { gesture: 'nod', minSec: 18, maxSec: 36 },
  },
  {
    id: 'thinking',
    basePose: (time) => {
      const thinkPhase = cycle(time, 2.6);
      return {
        tilt: 0.12 + 0.02 * Math.sin(TAU * thinkPhase),
        bounceY: -0.03 * (1 - Math.cos(TAU * cycle(time, 3.2))),
        eyeLookX: 0.68 + 0.04 * Math.sin(TAU * cycle(time, 2.2)),
        eyeLookY: -0.65 + 0.04 * Math.cos(TAU * cycle(time, 2.2)),
        leftArmRaise: 0.44 + 0.03 * Math.sin(TAU * thinkPhase),
        rightArmRaise: 0.04,
        antennaWag: 0.18 * Math.sin(TAU * cycle(time, 1.6)),
        glow: 0.7 + 0.2 * Math.sin(TAU * cycle(time, 1.4)),
        eyeOpen: 0.95,
        propPhase: cycle(time, 2.0),
      };
    },
    periodicGesture: { gesture: 'nod', minSec: 10, maxSec: 20 },
  },
  {
    id: 'coding',
    basePose: (time) => {
      const fastCycle = cycle(time, 0.2);
      const leftTap = Math.sin(TAU * fastCycle);
      const rightTap = Math.cos(TAU * fastCycle);
      const microScan = 0.25 * Math.sin(TAU * cycle(time, 0.9));
      return {
        tilt: 0.04,
        bounceY: 0.02 + 0.012 * Math.sin(TAU * cycle(time, 0.22)),
        leftArmRaise: 0.28 + 0.12 * Math.max(0, leftTap),
        rightArmRaise: 0.28 + 0.12 * Math.max(0, rightTap),
        eyeLookX: microScan,
        eyeLookY: 0.38,
        antennaWag: 0.08 * Math.sin(TAU * cycle(time, 0.4)),
        glow: 0.75 + 0.15 * Math.sin(TAU * cycle(time, 0.6)),
        propPhase: fastCycle,
      };
    },
    entranceGesture: 'alert',
  },
  {
    id: 'browsing',
    basePose: (time) => {
      const readCycle = cycle(time, 1.4);
      const scanX = readCycle < 0.85
        ? -0.75 + (readCycle / 0.85) * 1.5
        : 0.75 - ((readCycle - 0.85) / 0.15) * 1.5;
      return {
        eyeLookX: scanX,
        eyeLookY: -0.15,
        leftArmRaise: 0.32,
        rightArmRaise: 0.06,
        tilt: 0.06,
        antennaWag: 0.28 * Math.sin(TAU * cycle(time, 1.8)),
        bounceY: -0.03 * (1 - Math.cos(TAU * cycle(time, 2.2))),
        glow: 0.52,
        propPhase: readCycle,
      };
    },
    periodicGesture: { gesture: 'nod', minSec: 14, maxSec: 26 },
  },
  {
    id: 'processing',
    basePose: (time) => ({
      bounceY: 0.02 * Math.sin(TAU * cycle(time, 1.2)),
      antennaWag: 0.22 * Math.sin(TAU * cycle(time, 0.8)),
      leftArmRaise: 0.2 + 0.05 * Math.sin(TAU * cycle(time, 1.1)),
      rightArmRaise: 0.2 + 0.05 * Math.cos(TAU * cycle(time, 1.1)),
      glow: 0.75 + 0.15 * Math.sin(TAU * cycle(time, 0.9)),
      tilt: 0.03 * Math.sin(TAU * cycle(time, 1.6)),
      eyeLookX: 0.3 * Math.sin(TAU * cycle(time, 1.3)),
      eyeLookY: -0.06,
      propPhase: cycle(time, 2.2),
    }),
    entranceGesture: 'alert',
    periodicGesture: { gesture: 'shake', minSec: 14, maxSec: 24 },
  },
  {
    id: 'eureka',
    basePose: (time) => {
      const spark = Math.abs(Math.sin(TAU * cycle(time, 1.1)));
      return {
        bounceY: -0.32 * spark,
        leftArmRaise: 0.8 + 0.1 * Math.sin(TAU * cycle(time, 1.1)),
        rightArmRaise: 0.8 + 0.1 * Math.sin(TAU * cycle(time, 1.1)),
        antennaWag: 0.4,
        eyeOpen: 1,
        eyeLookY: -0.35,
        glow: 0.98,
        tilt: 0.02 * Math.sin(TAU * cycle(time, 2.0)),
        propPhase: cycle(time, 1.1),
      };
    },
    entranceGesture: 'eureka',
  },
  {
    id: 'confused',
    basePose: (time) => ({
      tilt: -0.22 + 0.03 * Math.sin(TAU * cycle(time, 2.2)),
      leftArmRaise: 0.5 + 0.04 * Math.sin(TAU * cycle(time, 2.0)),
      rightArmRaise: 0.5 + 0.04 * Math.sin(TAU * cycle(time, 2.0)),
      antennaWag: -0.38 + 0.06 * Math.sin(TAU * cycle(time, 2.2)),
      bounceY: -0.04 * (1 - Math.cos(TAU * cycle(time, 2.2))),
      eyeLookX: -0.4,
      eyeLookY: -0.18,
      glow: 0.45,
      propPhase: cycle(time, 1.8),
    }),
    entranceGesture: 'shrug',
    periodicGesture: { gesture: 'shrug', minSec: 8, maxSec: 15 },
  },
  {
    id: 'approval-pending',
    basePose: (time) => ({
      tilt: 0.22 + 0.03 * Math.sin(TAU * cycle(time, 1.2)),
      bounceY: -0.06 * Math.abs(Math.sin(TAU * cycle(time, 1.0))),
      leftArmRaise: 0.48 + 0.05 * Math.sin(TAU * cycle(time, 1.0)),
      rightArmRaise: 0.48 + 0.05 * Math.sin(TAU * cycle(time, 1.0)),
      antennaWag: 0.2 * Math.sin(TAU * cycle(time, 1.6)),
      eyeOpen: 1,
      eyeLookY: -0.12,
      glow: 0.85 + 0.15 * Math.sin(TAU * cycle(time, 1.0)),
      propPhase: cycle(time, 1.0),
    }),
    entranceGesture: 'alert',
    periodicGesture: { gesture: 'nod', minSec: 8, maxSec: 14 },
  },
  {
    id: 'listening',
    basePose: (time) => {
      const listenCycle = cycle(time, 2.4);
      return {
        tilt: 0.22 + 0.03 * Math.sin(TAU * listenCycle),
        antennaWag: 0.35 + 0.05 * Math.sin(TAU * cycle(time, 1.6)),
        eyeOpen: 1,
        eyeLookX: 0.4,
        eyeLookY: -0.18,
        rightArmRaise: 0.14 + 0.03 * Math.sin(TAU * cycle(time, 2.0)),
        leftArmRaise: 0.02,
        bounceY: -0.03 * Math.sin(TAU * listenCycle),
        glow: 0.72 + 0.15 * Math.sin(TAU * cycle(time, 1.2)),
        propPhase: cycle(time, 1.4),
      };
    },
    periodicGesture: { gesture: 'nod', minSec: 7, maxSec: 14 },
  },
  {
    id: 'greeting',
    basePose: (time) => {
      const wavePhase = cycle(time, 1.2);
      const waveHand = Math.sin(TAU * wavePhase);
      return {
        tilt: -0.12 + 0.03 * Math.sin(TAU * cycle(time, 2.4)),
        rightArmRaise: 0.7 + 0.25 * Math.max(0, waveHand),
        leftArmRaise: 0.05,
        antennaWag: 0.22 * Math.sin(TAU * wavePhase),
        bounceY: -0.1 * Math.abs(Math.sin(TAU * wavePhase)),
        eyeOpen: 0.95,
        glow: 0.75,
        propPhase: cycle(time, 1.2),
      };
    },
    entranceGesture: 'wave',
  },
  {
    id: 'success',
    basePose: (time) => {
      const jump = Math.abs(Math.sin(TAU * cycle(time, 0.75)));
      return {
        bounceY: -0.38 * jump,
        leftArmRaise: 0.9 + 0.06 * Math.sin(TAU * cycle(time, 0.75)),
        rightArmRaise: 0.9 + 0.06 * Math.sin(TAU * cycle(time, 0.75) + 0.6),
        antennaWag: 0.38 * Math.sin(TAU * cycle(time, 0.75)),
        eyeOpen: 0.55,
        glow: 0.95,
        tilt: 0.05 * Math.sin(TAU * cycle(time, 1.5)),
        propPhase: cycle(time, 2.0),
      };
    },
    entranceGesture: 'celebrate',
    periodicGesture: { gesture: 'celebrate', minSec: 14, maxSec: 22 },
  },
  {
    id: 'error',
    basePose: (time) => {
      const wobble = Math.sin(TAU * cycle(time, 2.4)) * 0.03;
      return {
        tilt: -0.12 + wobble,
        bounceY: 0.12 + 0.02 * Math.sin(TAU * cycle(time, 3.0)),
        antennaWag: -0.32 + wobble,
        leftArmRaise: 0.0,
        rightArmRaise: 0.0,
        eyeOpen: 0.65,
        eyeLookY: 0.4,
        eyeLookX: -0.06,
        glow: 0.18 + 0.08 * Math.sin(TAU * cycle(time, 1.5)),
        propPhase: cycle(time, 1.2),
      };
    },
    periodicGesture: { gesture: 'shake', minSec: 7, maxSec: 14 },
  },
  {
    id: 'sleeping',
    basePose: (time) => {
      const breath = Math.sin(TAU * cycle(time, 5.0));
      return {
        bounceY: 0.22 + 0.03 * breath,
        tilt: 0.03 * Math.sin(TAU * cycle(time, 7.0)),
        antennaWag: -0.32 + 0.03 * breath,
        leftArmRaise: 0.0,
        rightArmRaise: 0.0,
        eyeOpen: 0,
        eyeLookY: 0.4,
        glow: 0.15 + 0.05 * Math.max(0, breath),
        propPhase: cycle(time, 3.5),
      };
    },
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
  private nextBlinkSec = 0;
  private pendingDoubleBlink = false;
  private blinkStarts: Array<number> = [];
  private nextLookAroundSec = 0;
  private lookHoldUntilSec = 0;
  private lookTarget = { x: 0, y: 0 };
  private currentLook = { x: 0, y: 0 };
  private nextPeriodicGestureSec = 0;

  private lastComputedPose: MascotPose | null = null;
  private transitionFromPose: MascotPose | null = null;
  private transitionStartSec = 0;
  private isTransitioning = false;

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
    if (this.lastComputedPose) {
      this.transitionFromPose = { ...this.lastComputedPose };
      this.transitionStartSec = nowSec;
      this.isTransitioning = true;
    }
    this.currentMoodId = moodId;
    this.activeGesture = 'none';
    const definition = this.moods.get(moodId);
    if (!definition) {
      return;
    }
    if (definition.entranceGesture) {
      this.startGesture(definition.entranceGesture, nowSec);
    }
    this.scheduleNextPeriodic(nowSec, definition);
  }

  startGesture(gesture: MascotGestureId, nowSec: number): void {
    this.activeGesture = gesture;
    this.activeGestureStartSec = nowSec;
  }

  get moodId(): MascotMoodId {
    return this.currentMoodId;
  }

  poseAt(nowSec: number, gazeOverride?: { x: number; y: number }): MascotPose {
    if (this.startSec === null) {
      this.startSec = nowSec;
      this.lastPoseSec = nowSec;
      this.nextBlinkSec = nowSec + this.random(1.4, 3.2);
      this.nextLookAroundSec = nowSec + this.random(1.8, 4.0);
      const initial = this.moods.get(this.currentMoodId);
      if (initial?.periodicGesture) {
        this.scheduleNextPeriodic(nowSec, initial);
      }
    }
    const dt = clamp(nowSec - this.lastPoseSec, 0, 0.1);
    this.lastPoseSec = nowSec;
    this.advanceSchedules(nowSec);

    const targetPose = this.composePose(nowSec);
    this.applyLookDrift(targetPose, dt, gazeOverride);
    this.applyBlink(targetPose, nowSec);

    let finalPose: MascotPose = targetPose;
    if (this.isTransitioning && this.transitionFromPose) {
      const progress = (nowSec - this.transitionStartSec) / MOOD_BLEND_SEC;
      if (progress >= 1) {
        this.isTransitioning = false;
        this.transitionFromPose = null;
      } else {
        finalPose = lerpMascotPose(this.transitionFromPose, targetPose, easeOutCubic(progress));
      }
    }

    this.lastComputedPose = clampMascotPose(finalPose);
    return this.lastComputedPose;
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
        const raised = plateau(progress, 0.15, 0.85);
        const wag = Math.sin(progress * 6 * Math.PI);
        pose.antennaWag += raised * (0.3 + 0.2 * wag);
        pose.bounceY += -0.12 * bell(progress);
        pose.tilt += -0.15 * bell(progress);
        pose.rightArmRaise = Math.max(pose.rightArmRaise, raised * (0.75 + 0.25 * wag));
        break;
      }
      case 'hop': {
        const air = bell(clamp((progress - 0.15) / 0.7, 0, 1));
        pose.bounceY += -0.45 * air;
        pose.antennaWag += 0.25 * Math.sin(progress * 4 * Math.PI);
        break;
      }
      case 'celebrate': {
        const envelope = plateau(progress, 0.08, 0.9);
        const hops = Math.abs(Math.sin(progress * 4 * Math.PI));
        pose.bounceY += -0.45 * hops * envelope;
        pose.glow = Math.max(pose.glow, 0.95 * envelope);
        pose.leftArmRaise = Math.max(pose.leftArmRaise, envelope * (0.85 + 0.15 * Math.sin(progress * 8 * Math.PI)));
        pose.rightArmRaise = Math.max(pose.rightArmRaise, envelope * (0.85 + 0.15 * Math.sin(progress * 8 * Math.PI + 1.2)));
        pose.antennaWag += 0.35 * Math.sin(progress * 8 * Math.PI) * envelope;
        break;
      }
      case 'shrug': {
        const sh = bell(progress);
        pose.leftArmRaise = Math.max(pose.leftArmRaise, 0.55 * sh);
        pose.rightArmRaise = Math.max(pose.rightArmRaise, 0.55 * sh);
        pose.tilt += -0.2 * sh;
        pose.antennaWag += -0.38 * sh;
        break;
      }
      case 'eureka': {
        const air = bell(progress);
        pose.bounceY += -0.38 * air;
        pose.antennaWag = Math.max(pose.antennaWag, 0.5 * air);
        pose.glow = Math.max(pose.glow, 0.98 * air);
        pose.leftArmRaise = Math.max(pose.leftArmRaise, 0.85 * air);
        pose.rightArmRaise = Math.max(pose.rightArmRaise, 0.85 * air);
        break;
      }
      case 'nod': {
        const nod = bell(clamp(progress / 0.7, 0, 1));
        pose.bounceY += 0.1 * nod;
        pose.tilt += 0.14 * nod;
        pose.eyeLookY += 0.3 * nod;
        break;
      }
      case 'shake': {
        const shake = Math.sin(progress * 4 * Math.PI) * bell(progress);
        pose.tilt += 0.25 * shake;
        pose.antennaWag += 0.4 * shake;
        break;
      }
      case 'alert': {
        const alert = bell(progress);
        pose.eyeLookY = -0.25 * alert;
        pose.antennaWag += 0.3 * Math.sin(progress * 6 * Math.PI);
        pose.glow = Math.max(pose.glow, 0.9 * alert);
        break;
      }
      default:
        break;
    }
  }

  private applyBlink(pose: MutableMascotPose, nowSec: number): void {
    if (this.currentMoodId === 'sleeping') return;
    for (const start of this.blinkStarts) {
      const progress = (nowSec - start) / BLINK_DURATION;
      if (progress < 0 || progress > 1) continue;
      const closure = bell(progress);
      pose.eyeOpen = Math.min(pose.eyeOpen, 1 - closure);
    }
  }

  private applyLookDrift(
    pose: MutableMascotPose,
    dtSec: number,
    gazeOverride?: { x: number; y: number },
  ): void {
    const target = gazeOverride ?? this.lookTarget;
    const blend = 1 - Math.exp(-dtSec * 16);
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
      } else if (this.rng.unit() < 0.16) {
        this.pendingDoubleBlink = true;
        this.nextBlinkSec = nowSec + 0.3;
      } else {
        this.nextBlinkSec = nowSec + this.blinkInterval();
      }
    }
    this.blinkStarts = this.blinkStarts.filter((start) => nowSec - start <= BLINK_DURATION);

    if (nowSec >= this.nextLookAroundSec) {
      this.lookTarget = this.randomLookTarget();
      this.lookHoldUntilSec = nowSec + this.random(0.8, 1.8);
      this.nextLookAroundSec = this.lookHoldUntilSec + this.random(1.6, 3.8);
    } else if (nowSec >= this.lookHoldUntilSec) {
      this.lookTarget = { x: 0, y: 0 };
    }

    const definition = this.moods.get(this.currentMoodId);
    if (definition?.periodicGesture && nowSec >= this.nextPeriodicGestureSec && this.activeGesture === 'none') {
      this.startGesture(definition.periodicGesture.gesture, nowSec);
      this.scheduleNextPeriodic(nowSec, definition);
    }
  }

  private scheduleNextPeriodic(nowSec: number, definition: MascotMoodDefinition): void {
    if (!definition.periodicGesture) {
      return;
    }
    const { minSec, maxSec } = definition.periodicGesture;
    this.nextPeriodicGestureSec = nowSec + this.random(minSec, maxSec);
  }

  private blinkInterval(): number {
    return this.currentMoodId === 'listening' ? this.random(1.8, 3.6) : this.random(2.2, 5.0);
  }

  private randomLookTarget(): { x: number; y: number } {
    const magnitude = this.random(0.3, 0.85);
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
