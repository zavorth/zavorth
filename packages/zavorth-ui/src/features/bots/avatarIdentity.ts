/**
 * Agent identity synthesis.
 *
 * This module is the single source of truth for how a Zavorth agent gets a
 * face. It is deliberately pure: the same inputs always produce the same
 * identity, there is no clock, no randomness outside the seeded generator and
 * no React. The renderer consumes it, the tests consume it, and the desktop
 * stores only the handful of fields it already owns (name, shape, color).
 *
 * The face is a continuous function of the agent name:
 *
 *   - the name is hashed with FNV-1a and drives a mulberry32 generator;
 *   - the generator yields a color, two silhouette archetypes, the blend
 *     between them, four harmonic waves, a top taper, two stretch factors and
 *     the spherical projection of the eyes;
 *   - the body is a closed polar spline sampled at 64 rays;
 *   - the eyes are two capsules projected on a sphere, so yaw, pitch and roll
 *     make the gaze readable at a glance.
 *
 * Renaming an agent therefore changes its face, which is exactly what the
 * user expects while typing in the forge.
 */

/** Canonical silhouette families an agent face can take. */
export const AVATAR_SHAPE_IDS = [
  'circle',
  'teardrop',
  'pebble',
  'squircle',
  'gumdrop',
  'triangle',
  'hexagon',
  'cloud',
  'star',
] as const;

/** Silhouette family identifier. */
export type AvatarShapeId = (typeof AVATAR_SHAPE_IDS)[number];

/** Brand-neutral accent colors an agent face can take. */
export const AVATAR_PALETTE = [
  { id: 'onyx', hex: '#18181b' },
  { id: 'blue', hex: '#007aff' },
  { id: 'teal', hex: '#30b0c7' },
  { id: 'green', hex: '#34c759' },
  { id: 'amber', hex: '#f5a623' },
  { id: 'orange', hex: '#f36c21' },
  { id: 'red', hex: '#eb423f' },
  { id: 'pink', hex: '#e94f89' },
  { id: 'purple', hex: '#7b61ff' },
  { id: 'brown', hex: '#8d5b36' },
] as const;

/** Accent color identifier. */
export type AvatarPaletteId = (typeof AVATAR_PALETTE)[number]['id'];

/**
 * Silhouettes persisted by older releases, mapped onto the current families.
 *
 * A stored value outside the current vocabulary never breaks the face: it is
 * translated to the closest family, and an unknown value falls back to the
 * silhouette derived from the seed.
 */
const LEGACY_SHAPE_ALIASES: Readonly<Record<string, AvatarShapeId>> = {
  pill: 'gumdrop',
  drop: 'teardrop',
  cube: 'squircle',
  blob: 'pebble',
  orb: 'circle',
  sphere: 'circle',
};

/** Narrows an arbitrary stored value to a known silhouette family. */
export function isAvatarShapeId(value: string | undefined): value is AvatarShapeId {
  return value !== undefined && (AVATAR_SHAPE_IDS as readonly string[]).includes(value);
}

/**
 * Resolves a stored silhouette into the current vocabulary.
 *
 * Agents persisted before the identity engine may carry a silhouette the
 * product no longer knows. Those are translated to the closest family; a value
 * with no equivalent falls back to the silhouette derived from the seed.
 */
export function resolveAvatarShape(value: string | undefined): AvatarShapeId | undefined {
  if (isAvatarShapeId(value)) return value;
  if (!value) return undefined;
  return LEGACY_SHAPE_ALIASES[value.trim().toLowerCase()];
}

/**
 * The complete visual description of an agent face.
 *
 * Every field is either stored on the agent or derived from the seed, so the
 * face survives a restart without any extra persistence.
 */
export interface AvatarDna {
  /** Hex digest of the seed, shown to the user as the identity fingerprint. */
  readonly fingerprint: string;
  /** Human-readable name this identity was synthesized for. */
  readonly name: string;
  /** Fill color of the body. */
  readonly color: string;
  /** Color the seed would produce on its own, regardless of any override. */
  readonly proceduralColor: string;
  /** Dominant silhouette family. */
  readonly primaryShape: AvatarShapeId;
  /** Alias for primaryShape, kept for backward compatibility. */
  readonly shape: AvatarShapeId;
  /** Secondary silhouette family blended into the dominant one. */
  readonly secondaryShape: AvatarShapeId;
  /** Weight of the secondary family, from 0 to 1. */
  readonly shapeBlend: number;
  /** Global amplitude of the harmonic waves. */
  readonly harmonicAmp: number;
  /** Amplitude of the second-order harmonic. */
  readonly amp2: number;
  /** Amplitude of the third-order harmonic. */
  readonly amp3: number;
  /** Amplitude of the fourth-order harmonic. */
  readonly amp4: number;
  /** Amplitude of the fifth-order harmonic. */
  readonly amp5: number;
  /** Phase of the second-order harmonic, in radians. */
  readonly phase2: number;
  /** Phase of the third-order harmonic, in radians. */
  readonly phase3: number;
  /** Phase of the fourth-order harmonic, in radians. */
  readonly phase4: number;
  /** Phase of the fifth-order harmonic, in radians. */
  readonly phase5: number;
  /** Narrowing of the top of the body. */
  readonly topTaper: number;
  /** Horizontal scale of the body. */
  readonly stretchX: number;
  /** Vertical scale of the body. */
  readonly stretchY: number;
  /** Horizontal rotation of the gaze, in degrees. */
  readonly yaw: number;
  /** Vertical rotation of the gaze, in degrees. */
  readonly pitch: number;
  /** Rotation of the eye pair around its own center, in degrees. */
  readonly roll: number;
  /** Rotation of the whole body, in degrees. */
  readonly tilt: number;
  /** Eye height, in viewBox units. */
  readonly eyeHeight: number;
  /** Eye width, in viewBox units. */
  readonly eyeWidth: number;
  /** Eye separation, in viewBox units. */
  readonly eyeSpacing: number;
  /** Whether this identity belongs to a coordinator. */
  readonly coordinator: boolean;
}

/** Partial identity supplied by the user through the forge. */
export interface AvatarIdentityOverrides {
  /** Name to synthesize from. Defaults to the seed name. */
  readonly name?: string | undefined;
  /** Explicit body color. Falls back to the color derived from the seed. */
  readonly color?: string | undefined;
  /** Explicit silhouette family. Falls back to the one derived from the seed. */
  readonly shape?: AvatarShapeId | undefined;
}

/** Offset applied to the gaze, in degrees. */
export interface AvatarGaze {
  readonly yaw: number;
  readonly pitch: number;
}

/** Gaze that looks straight ahead. */
export const NEUTRAL_GAZE: AvatarGaze = { yaw: 0, pitch: 0 };

/** 32-bit FNV-1a digest — stable across runs and platforms. */
export function fingerprintOf(text: string): number {
  let hash = 0x811c9dc5;
  const value = String(text ?? '');
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Seeded pseudo-random generator — the only source of variation. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** Converts a continuous hue/saturation/lightness triple into a hex color. */
export function hslToHex(hue: number, saturation: number, lightness: number): string {
  const normalizedHue = ((hue % 360) + 360) % 360;
  const normalizedSaturation = Math.max(0, Math.min(100, saturation)) / 100;
  const normalizedLightness = Math.max(0, Math.min(100, lightness)) / 100;
  const chroma = (1 - Math.abs(2 * normalizedLightness - 1)) * normalizedSaturation;
  const secondary = chroma * (1 - Math.abs(((normalizedHue / 60) % 2) - 1));
  const lift = normalizedLightness - chroma / 2;

  let red = 0;
  let green = 0;
  let blue = 0;
  if (normalizedHue < 60) {
    red = chroma;
    green = secondary;
  } else if (normalizedHue < 120) {
    red = secondary;
    green = chroma;
  } else if (normalizedHue < 180) {
    green = chroma;
    blue = secondary;
  } else if (normalizedHue < 240) {
    green = secondary;
    blue = chroma;
  } else if (normalizedHue < 300) {
    red = secondary;
    blue = chroma;
  } else {
    red = chroma;
    blue = secondary;
  }

  const toHex = (channel: number): string =>
    Math.round((channel + lift) * 255)
      .toString(16)
      .padStart(2, '0');

  return `#${toHex(red)}${toHex(green)}${toHex(blue)}`;
}

/** Radius of a silhouette family at a given polar angle. */
export function shapeRadius(shape: AvatarShapeId, theta: number): number {
  switch (shape) {
    case 'circle':
      return 44;
    case 'teardrop':
      return 41 + 5.5 * Math.cos(theta) - 3.2 * Math.cos(2 * theta);
    case 'pebble':
      return 42 + 2.8 * Math.cos(2 * theta - 0.5) + 2.2 * Math.sin(3 * theta + 0.4);
    case 'squircle':
      return 41.5 + 3.2 * Math.cos(4 * (theta - Math.PI / 4));
    case 'gumdrop':
      return 41.5 + 4.2 * Math.sin(theta) + 2.5 * Math.cos(2 * theta + Math.PI / 2);
    case 'triangle':
      return 40.5 + 4.8 * Math.cos(3 * (theta - Math.PI));
    case 'hexagon':
      return 42 + 2 * Math.cos(6 * theta);
    case 'cloud':
      return 40.5 + 3.6 * Math.cos(5 * theta) + 1.8 * Math.sin(3 * theta);
    case 'star':
      return 40.5 + 4.2 * Math.cos(5 * theta);
    default:
      return 43;
  }
}

/** A single point of the body outline. */
export interface AvatarPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * Builds the body outline as a closed cubic spline through polar samples.
 *
 * Two silhouette families are blended, four harmonic waves are added and the
 * result is tapered and stretched, which is what gives every name a distinct
 * but coherent silhouette.
 */
export function buildBodyPath(dna: AvatarDna, samples = 64): string {
  const points: AvatarPoint[] = [];
  for (let index = 0; index < samples; index += 1) {
    const theta = (index / samples) * Math.PI * 2;
    const primary = shapeRadius(dna.primaryShape, theta);
    const secondary = shapeRadius(dna.secondaryShape, theta);
    let radius = primary * (1 - dna.shapeBlend) + secondary * dna.shapeBlend;

    if (dna.harmonicAmp > 0) {
      const harmonic =
        Math.cos(2 * theta + dna.phase2) * dna.amp2 +
        Math.sin(3 * theta + dna.phase3) * dna.amp3 +
        Math.cos(4 * theta + dna.phase4) * dna.amp4 +
        Math.sin(5 * theta + dna.phase5) * dna.amp5;
      radius += harmonic * dna.harmonicAmp;
    }

    if (dna.topTaper !== 0) {
      radius += Math.cos(theta) * -dna.topTaper;
    }

    const clamped = Math.max(30, Math.min(47, radius));
    points.push({
      x: 50 + Math.sin(theta) * clamped * dna.stretchX,
      y: 50 - Math.cos(theta) * clamped * dna.stretchY,
    });
  }

  const tension = 0.22;
  const first = points[0]!;
  let path = `M ${first.x.toFixed(2)},${first.y.toFixed(2)} `;
  for (let index = 0; index < samples; index += 1) {
    const previous = points[(index - 1 + samples) % samples]!;
    const current = points[index]!;
    const next = points[(index + 1) % samples]!;
    const afterNext = points[(index + 2) % samples]!;
    const control1x = current.x + (next.x - previous.x) * tension;
    const control1y = current.y + (next.y - previous.y) * tension;
    const control2x = next.x - (afterNext.x - current.x) * tension;
    const control2y = next.y - (afterNext.y - current.y) * tension;
    path += `C ${control1x.toFixed(2)},${control1y.toFixed(2)} ${control2x.toFixed(2)},${control2y.toFixed(2)} ${next.x.toFixed(2)},${next.y.toFixed(2)} `;
  }
  return `${path}Z`;
}

/** Placement of the eye pair after the spherical projection. */
export interface AvatarEyeProjection {
  /** Center of the eye pair along the horizontal axis. */
  readonly centerX: number;
  /** Center of the eye pair along the vertical axis. */
  readonly centerY: number;
  /** Left eye center. */
  readonly leftX: number;
  /** Right eye center. */
  readonly rightX: number;
  /** Height shared by both eyes. */
  readonly height: number;
  /** Width of the left eye after the perspective foreshortening. */
  readonly leftWidth: number;
  /** Width of the right eye after the perspective foreshortening. */
  readonly rightWidth: number;
  /** Rotation of the eye pair around its own center, in degrees. */
  readonly roll: number;
}

/**
 * Projects the eye pair onto a sphere.
 *
 * Yaw slides the pair sideways and foreshortens it, pitch lifts it and rolls
 * it, and each eye gets its own perspective factor so the face reads as a
 * volume instead of a flat mask.
 */
export function projectEyes(dna: AvatarDna, gaze: AvatarGaze = NEUTRAL_GAZE): AvatarEyeProjection {
  const totalYaw = Math.max(-42, Math.min(42, dna.yaw + gaze.yaw));
  const totalPitch = Math.max(-34, Math.min(34, dna.pitch + gaze.pitch));
  const yawRad = (totalYaw * Math.PI) / 180;
  const pitchRad = (totalPitch * Math.PI) / 180;

  const sphereRadius = 24;
  const centerX = 50 + Math.sin(yawRad) * sphereRadius;
  const centerY = 50 + Math.sin(pitchRad) * sphereRadius * Math.cos(yawRad * 0.5);

  const cosYaw = Math.max(0.55, Math.cos(yawRad));
  const cosPitch = Math.max(0.65, Math.cos(pitchRad));
  const leftPerspective = Math.max(0.62, Math.min(1.12, Math.cos(yawRad + 0.22)));
  const rightPerspective = Math.max(0.62, Math.min(1.12, Math.cos(yawRad - 0.22)));

  const halfGap = dna.eyeSpacing * 0.5 * cosYaw;

  return {
    centerX,
    centerY,
    leftX: centerX - halfGap,
    rightX: centerX + halfGap,
    height: dna.eyeHeight * cosPitch,
    leftWidth: dna.eyeWidth * leftPerspective,
    rightWidth: dna.eyeWidth * rightPerspective,
    roll: dna.roll,
  };
}

/** Resolves whether a name belongs to a coordinator identity. */
export function isCoordinatorName(name: string): boolean {
  const normalized = name.trim().toLowerCase();
  return (
    normalized.includes('coordenador') ||
    normalized.includes('coordinator') ||
    normalized === 'chefe' ||
    normalized === 'chief of staff' ||
    normalized === 'mini'
  );
}

/**
 * The canonical identity of a coordinator.
 *
 * A coordinator is the reference face of the product: a perfect sphere in
 * onyx with a calm, tilted gaze. It is stable and deliberately not derived
 * from the generator.
 */
function coordinatorDna(name: string, color?: string | undefined): AvatarDna {
  return {
    fingerprint: 'CHIEF001',
    name,
    color: color ?? '#18181b',
    proceduralColor: '#18181b',
    primaryShape: 'circle',
    shape: 'circle',
    secondaryShape: 'circle',
    shapeBlend: 0,
    harmonicAmp: 0,
    amp2: 0,
    amp3: 0,
    amp4: 0,
    amp5: 0,
    phase2: 0,
    phase3: 0,
    phase4: 0,
    phase5: 0,
    topTaper: 0,
    stretchX: 1,
    stretchY: 1,
    yaw: 12,
    pitch: -8,
    roll: -20,
    tilt: -1,
    eyeHeight: 23,
    eyeWidth: 8.5,
    eyeSpacing: 16.5,
    coordinator: true,
  };
}

/**
 * Synthesizes the full identity of an agent from its name.
 *
 * The name is the seed: renaming an agent changes its face, which is exactly
 * what the user expects when they type a new name in the forge.
 *
 * An agent without a name has no seed, so it wears the canonical coordinator
 * face — the reference identity of the product — instead of an arbitrary one.
 * The moment the name arrives, the procedural identity takes over.
 */
export function synthesizeAvatarDna(name: string, overrides: AvatarIdentityOverrides = {}): AvatarDna {
  const trimmedName = (overrides.name ?? name ?? '').trim();
  const resolvedName = trimmedName || 'Zavorth';
  const explicitShape = overrides.shape;

  if (!trimmedName && !explicitShape) {
    return coordinatorDna(resolvedName, overrides.color);
  }

  if (isCoordinatorName(resolvedName) && !explicitShape) {
    return coordinatorDna(resolvedName, overrides.color);
  }

  const seed = fingerprintOf(resolvedName);
  const random = seededRandom(seed);

  const hue = random() * 360;
  const saturation = 72 + random() * 22;
  const lightness = 45 + random() * 15;
  const proceduralColor = hslToHex(hue, saturation, lightness);

  const primaryIndex = Math.floor(random() * AVATAR_SHAPE_IDS.length);
  const secondaryIndex = Math.floor(random() * AVATAR_SHAPE_IDS.length);
  const shapeBlend = random();

  const amp2 = (random() - 0.5) * 4.2;
  const amp3 = (random() - 0.5) * 3.6;
  const amp4 = (random() - 0.5) * 2.8;
  const amp5 = (random() - 0.5) * 2.4;
  const phase2 = random() * Math.PI * 2;
  const phase3 = random() * Math.PI * 2;
  const phase4 = random() * Math.PI * 2;
  const phase5 = random() * Math.PI * 2;

  const topTaper = (random() - 0.45) * 5;
  const stretchX = 0.94 + random() * 0.12;
  const stretchY = 0.94 + random() * 0.12;

  const yaw = (random() - 0.5) * 54;
  const pitch = (random() - 0.5) * 40;
  const roll = (random() - 0.5) * 36;
  const tilt = (random() - 0.5) * 16;

  const eyeHeight = 19 + random() * 8;
  const eyeWidth = 6.2 + random() * 2.4;
  const eyeSpacing = 11.5 + random() * 4.5;

  const primaryShape = explicitShape ?? AVATAR_SHAPE_IDS[primaryIndex]!;
  const secondaryShape = explicitShape ?? AVATAR_SHAPE_IDS[secondaryIndex]!;

  return {
    fingerprint: seed.toString(16).toUpperCase().padStart(8, '0'),
    name: resolvedName,
    color: overrides.color ?? proceduralColor,
    proceduralColor,
    primaryShape,
    shape: primaryShape,
    secondaryShape,
    shapeBlend: explicitShape ? 0 : shapeBlend,
    harmonicAmp: explicitShape ? 0.35 : 1,
    amp2,
    amp3,
    amp4,
    amp5,
    phase2,
    phase3,
    phase4,
    phase5,
    topTaper,
    stretchX,
    stretchY,
    yaw,
    pitch,
    roll,
    tilt,
    eyeHeight,
    eyeWidth,
    eyeSpacing,
    coordinator: false,
  };
}

/**
 * Serializes an identity into a standalone SVG document.
 *
 * Used by the export action: the file is self-contained, uses no external
 * font and can be dropped anywhere.
 */
export function buildAvatarSvg(dna: AvatarDna): string {
  const bodyPath = buildBodyPath(dna);
  const eyes = projectEyes(dna);
  const eyeColor = '#ffffff';
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256">',
    `  <g transform="rotate(${dna.tilt.toFixed(2)} 50 50)">`,
    `    <path d="${bodyPath}" fill="${dna.color}"/>`,
    `    <g transform="rotate(${eyes.roll.toFixed(2)} ${eyes.centerX.toFixed(2)} ${eyes.centerY.toFixed(2)})">`,
    `      <rect x="${(eyes.leftX - eyes.leftWidth / 2).toFixed(2)}" y="${(eyes.centerY - eyes.height / 2).toFixed(2)}" width="${eyes.leftWidth.toFixed(2)}" height="${eyes.height.toFixed(2)}" rx="${(eyes.leftWidth / 2).toFixed(2)}" fill="${eyeColor}"/>`,
    `      <rect x="${(eyes.rightX - eyes.rightWidth / 2).toFixed(2)}" y="${(eyes.centerY - eyes.height / 2).toFixed(2)}" width="${eyes.rightWidth.toFixed(2)}" height="${eyes.height.toFixed(2)}" rx="${(eyes.rightWidth / 2).toFixed(2)}" fill="${eyeColor}"/>`,
    '    </g>',
    '  </g>',
    '</svg>',
  ].join('\n');
}

/** Name stems used by the generator — short, pronounceable, brand-neutral. */
const NAME_HEADS = [
  'Astra',
  'Cael',
  'Cyra',
  'Duna',
  'Echo',
  'Faro',
  'Iris',
  'Juno',
  'Kaia',
  'Lumen',
  'Nivo',
  'Onda',
  'Prisma',
  'Runa',
  'Sol',
  'Tara',
  'Vela',
  'Zeta',
  'Nimbo',
  'Boreal',
  'Cintra',
  'Enia',
  'Galio',
  'Hale',
  'Ibis',
  'Lira',
  'Mirage',
  'Nexo',
  'Orbe',
  'Pulsar',
  'Quanta',
  'Rubi',
  'Sirius',
  'Talos',
  'Ubik',
  'Vetor',
  'Zenite',
  'Alma',
  'Brisa',
  'Canto',
  'Eolo',
  'Fusco',
  'Gastro',
] as const;

/** Name endings used by the generator. */
const NAME_TAILS = ['', 'Nucleo', 'Vetor', 'Fluxo', 'Enlace', 'Orbita', 'Sinal', 'Forma'] as const;

/**
 * Proposes a name for a new agent.
 *
 * The generator is seeded, so the same nonce always proposes the same name —
 * which keeps the forge reproducible for tests and for support sessions.
 */
export function proposeAvatarName(nonce = 0): string {
  const random = seededRandom(fingerprintOf('zavorth-agent-name') + nonce * 0x9e3779b9);
  const head = NAME_HEADS[Math.floor(random() * NAME_HEADS.length)]!;
  const tail = NAME_TAILS[Math.floor(random() * NAME_TAILS.length)]!;
  return tail ? `${head} ${tail}` : head;
}
