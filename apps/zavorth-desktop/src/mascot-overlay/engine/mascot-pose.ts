/**
 * Vendored copy of mascot-pose.ts from apps/zavorth-control-vite-shell/src/components/companion
 * (source of truth). Keep pose/motion/geometry changes in sync between both apps.
 */
export type MascotMoodId =
  | 'idle'
  | 'thinking'
  | 'coding'
  | 'browsing'
  | 'processing'
  | 'eureka'
  | 'confused'
  | 'approval-pending'
  | 'listening'
  | 'greeting'
  | 'success'
  | 'error'
  | 'sleeping';

export type MascotGestureId =
  | 'none'
  | 'wave'
  | 'hop'
  | 'celebrate'
  | 'nod'
  | 'shake'
  | 'shrug'
  | 'eureka'
  | 'alert';

export interface MascotGaze {
  readonly x: number;
  readonly y: number;
}

export interface MascotPose {
  readonly eyeOpen: number;
  readonly eyeLookX: number;
  readonly eyeLookY: number;
  readonly bounceY: number;
  readonly tilt: number;
  readonly antennaWag: number;
  readonly leftArmRaise: number;
  readonly rightArmRaise: number;
  readonly glow: number;
  readonly propPhase: number;
  readonly gaze: MascotGaze;
}

export interface MascotMoodDefinition {
  readonly id: MascotMoodId;
  readonly basePose: (timeSec: number) => Partial<MascotPose>;
  readonly entranceGesture?: MascotGestureId;
  readonly periodicGesture?: { gesture: MascotGestureId; minSec: number; maxSec: number };
  readonly gazeOverride?: (timeSec: number) => MascotGaze;
}

const clamp = (value: number, min: number, max: number): number =>
  Number.isFinite(value) ? Math.min(Math.max(value, min), max) : 0;
const clamp01 = (value: number): number => clamp(value, 0, 1);
const clampSigned = (value: number): number => clamp(value, -1, 1);

export function createMascotPose(partial: Partial<MascotPose> = {}): MascotPose {
  return {
    eyeOpen: clamp01(partial.eyeOpen ?? 1),
    eyeLookX: clampSigned(partial.eyeLookX ?? 0),
    eyeLookY: clampSigned(partial.eyeLookY ?? 0),
    bounceY: clampSigned(partial.bounceY ?? 0),
    tilt: clampSigned(partial.tilt ?? 0),
    antennaWag: clampSigned(partial.antennaWag ?? 0),
    leftArmRaise: clamp01(partial.leftArmRaise ?? 0),
    rightArmRaise: clamp01(partial.rightArmRaise ?? 0),
    glow: clamp01(partial.glow ?? 0.3),
    propPhase: Number.isFinite(partial.propPhase ?? 0) ? (partial.propPhase as number) : 0,
    gaze: {
      x: clampSigned(partial.gaze?.x ?? 0),
      y: clampSigned(partial.gaze?.y ?? 0),
    },
  };
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function lerpMascotPose(poseA: MascotPose, poseB: MascotPose, t: number): MascotPose {
  const alpha = clamp01(t);
  return createMascotPose({
    eyeOpen: lerp(poseA.eyeOpen, poseB.eyeOpen, alpha),
    eyeLookX: lerp(poseA.eyeLookX, poseB.eyeLookX, alpha),
    eyeLookY: lerp(poseA.eyeLookY, poseB.eyeLookY, alpha),
    bounceY: lerp(poseA.bounceY, poseB.bounceY, alpha),
    tilt: lerp(poseA.tilt, poseB.tilt, alpha),
    antennaWag: lerp(poseA.antennaWag, poseB.antennaWag, alpha),
    leftArmRaise: lerp(poseA.leftArmRaise, poseB.leftArmRaise, alpha),
    rightArmRaise: lerp(poseA.rightArmRaise, poseB.rightArmRaise, alpha),
    glow: lerp(poseA.glow, poseB.glow, alpha),
    propPhase: poseB.propPhase,
    gaze: {
      x: lerp(poseA.gaze.x, poseB.gaze.x, alpha),
      y: lerp(poseA.gaze.y, poseB.gaze.y, alpha),
    },
  });
}

export function clampMascotPose(pose: MascotPose): MascotPose {
  return createMascotPose(pose);
}

export function staticMascotPose(mood: MascotMoodId): MascotPose {
  const base = createMascotPose();
  switch (mood) {
    case 'thinking':
      return createMascotPose({
        ...base,
        tilt: 0.12,
        eyeLookX: 0.65,
        eyeLookY: -0.65,
        leftArmRaise: 0.45,
        rightArmRaise: 0.05,
        antennaWag: 0.2,
        glow: 0.75,
      });
    case 'coding':
      return createMascotPose({
        ...base,
        tilt: 0.04,
        bounceY: 0.02,
        leftArmRaise: 0.32,
        rightArmRaise: 0.32,
        eyeLookY: 0.35,
        antennaWag: 0.08,
        glow: 0.75,
      });
    case 'eureka':
      return createMascotPose({
        ...base,
        bounceY: -0.35,
        leftArmRaise: 0.85,
        rightArmRaise: 0.85,
        antennaWag: 0.45,
        glow: 0.98,
      });
    case 'confused':
      return createMascotPose({
        ...base,
        tilt: -0.22,
        leftArmRaise: 0.52,
        rightArmRaise: 0.52,
        antennaWag: -0.38,
        eyeLookX: -0.4,
        eyeLookY: -0.2,
        glow: 0.4,
      });
    case 'sleeping':
      return createMascotPose({
        ...base,
        bounceY: 0.25,
        eyeOpen: 0,
        antennaWag: -0.35,
        tilt: 0.04,
        glow: 0.15,
      });
    case 'processing':
      return createMascotPose({
        ...base,
        glow: 0.85,
        leftArmRaise: 0.2,
        rightArmRaise: 0.2,
        antennaWag: 0.25,
        eyeLookX: 0.3,
        eyeLookY: -0.05,
      });
    case 'approval-pending':
      return createMascotPose({
        ...base,
        tilt: 0.22,
        leftArmRaise: 0.48,
        rightArmRaise: 0.48,
        bounceY: -0.04,
        glow: 0.8,
      });
    case 'success':
      return createMascotPose({
        ...base,
        bounceY: -0.32,
        leftArmRaise: 0.92,
        rightArmRaise: 0.92,
        eyeOpen: 0.55,
        antennaWag: 0.35,
        glow: 0.9,
      });
    case 'greeting':
      return createMascotPose({
        ...base,
        rightArmRaise: 0.82,
        leftArmRaise: 0.04,
        tilt: -0.12,
        glow: 0.65,
      });
    case 'listening':
      return createMascotPose({
        ...base,
        tilt: 0.22,
        eyeLookY: -0.2,
        eyeLookX: 0.4,
        antennaWag: 0.35,
        rightArmRaise: 0.14,
      });
    case 'browsing':
      return createMascotPose({
        ...base,
        eyeLookX: 0.7,
        leftArmRaise: 0.32,
        tilt: 0.06,
      });
    case 'error':
      return createMascotPose({
        ...base,
        tilt: -0.12,
        eyeOpen: 0.65,
        eyeLookY: 0.4,
        antennaWag: -0.32,
        bounceY: 0.12,
        glow: 0.18,
      });
    case 'idle':
    default:
      return base;
  }
}
