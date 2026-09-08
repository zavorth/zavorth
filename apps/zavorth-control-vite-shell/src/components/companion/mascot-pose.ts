export type MascotMoodId =
  | 'idle'
  | 'processing'
  | 'browsing'
  | 'approval-pending'
  | 'success'
  | 'greeting'
  | 'listening'
  | 'error';

export type MascotGestureId = 'none' | 'wave' | 'hop' | 'celebrate' | 'nod' | 'shake' | 'alert';

export interface MascotGaze {
  readonly x: number;
  readonly y: number;
}

export interface MascotPose {
  readonly eyeOpen: number;
  readonly eyeLookX: number;
  readonly eyeLookY: number;
  readonly blush: number;
  readonly bounceY: number;
  readonly tilt: number;
  readonly orbitAngle: number;
  readonly orbitSpeed: number;
  readonly glow: number;
  readonly mouthOpen: number;
  readonly antennaWag: number;
  readonly scalePulse: number;
  readonly attentionPulse: number;
  readonly leftArmRaise: number;
  readonly rightArmRaise: number;
  readonly gaze: MascotGaze;
}

export interface MascotMoodDefinition {
  readonly id: MascotMoodId;
  readonly basePose: (timeSec: number) => Partial<MascotPose>;
  readonly entranceGesture?: MascotGestureId;
  readonly periodicGesture?: { gesture: MascotGestureId; minSec: number; maxSec: number };
  readonly gazeOverride?: (timeSec: number) => MascotGaze;
}

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);
const clamp01 = (value: number): number => clamp(value, 0, 1);
const clampSigned = (value: number): number => clamp(value, -1, 1);

export function createMascotPose(partial: Partial<MascotPose> = {}): MascotPose {
  return {
    eyeOpen: clamp01(partial.eyeOpen ?? 1),
    eyeLookX: clampSigned(partial.eyeLookX ?? 0),
    eyeLookY: clampSigned(partial.eyeLookY ?? 0),
    blush: clamp01(partial.blush ?? 0),
    bounceY: clampSigned(partial.bounceY ?? 0),
    tilt: clampSigned(partial.tilt ?? 0),
    orbitAngle: Number.isFinite(partial.orbitAngle ?? 0) ? (partial.orbitAngle as number) : 0,
    orbitSpeed: clamp01(partial.orbitSpeed ?? 0.25),
    glow: clamp01(partial.glow ?? 0.3),
    mouthOpen: clamp01(partial.mouthOpen ?? 0),
    antennaWag: clampSigned(partial.antennaWag ?? 0),
    scalePulse: clamp01(partial.scalePulse ?? 0),
    attentionPulse: clamp01(partial.attentionPulse ?? 0),
    leftArmRaise: clamp01(partial.leftArmRaise ?? 0),
    rightArmRaise: clamp01(partial.rightArmRaise ?? 0),
    gaze: {
      x: clampSigned(partial.gaze?.x ?? 0),
      y: clampSigned(partial.gaze?.y ?? 0),
    },
  };
}

export function clampMascotPose(pose: MascotPose): MascotPose {
  return createMascotPose(pose);
}

export function staticMascotPose(mood: MascotMoodId): MascotPose {
  // Reuse mood-system partial when a mood is registered; fallback is neutral.
  const base = createMascotPose();
  switch (mood) {
    case 'processing':
      return createMascotPose({ ...base, glow: 0.85, orbitSpeed: 0.9 });
    case 'approval-pending':
      return createMascotPose({ ...base, tilt: 0.5, blush: 0.8, glow: 0.85, eyeOpen: 1 });
    case 'success':
      return createMascotPose({ ...base, blush: 0.85, mouthOpen: 0.5, glow: 0.95 });
    case 'browsing':
      return createMascotPose({ ...base, orbitSpeed: 0.55, eyeLookX: 0.7 });
    case 'listening':
      return createMascotPose({ ...base, eyeOpen: 1, eyeLookY: -0.2, glow: 0.5 });
    case 'greeting':
      return createMascotPose({ ...base, blush: 0.7, mouthOpen: 0.2, glow: 0.6 });
    case 'error':
      return createMascotPose({ ...base, eyeOpen: 0.7, eyeLookY: 0.4, tilt: -0.3 });
    case 'idle':
    default:
      return base;
  }
}
