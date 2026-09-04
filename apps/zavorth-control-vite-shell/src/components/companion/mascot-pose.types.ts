export type MascotMood = 'idle' | 'processing' | 'browsing' | 'approval-pending' | 'success';

export type MascotGesture = 'wave' | 'hop' | 'celebrate' | 'none';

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
}

export interface MascotPalette {
  readonly body: string;
  readonly bodyDark: string;
  readonly eye: string;
  readonly eyeGlow: string;
  readonly blush: string;
  readonly accent: string;
  readonly ring: string;
}

export const MASCOT_PALETTE_DARK: MascotPalette = {
  body: '#134e4a',
  bodyDark: '#0b2e2b',
  eye: '#a7f3d0',
  eyeGlow: '#00ffaa',
  blush: '#5eead4',
  accent: '#00ffaa',
  ring: '#2dd4bf',
};

export const MASCOT_PALETTE_LIGHT: MascotPalette = {
  body: '#ccfbf1',
  bodyDark: '#5eead4',
  eye: '#0f766e',
  eyeGlow: '#0d9488',
  blush: '#f9a8d4',
  accent: '#0d9488',
  ring: '#14b8a6',
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function clampSigned(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(-1, value));
}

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
  };
}

export function paletteForTheme(dark: boolean): MascotPalette {
  return dark ? MASCOT_PALETTE_DARK : MASCOT_PALETTE_LIGHT;
}
