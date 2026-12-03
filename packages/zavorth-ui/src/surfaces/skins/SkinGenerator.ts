/**
 * Procedural Sentinel skin generator — deterministic OKLCH derivation.
 * Ported from legacy Zavorth Dock skin generator (§15 F2).
 * Every accent color resolves to a complete OrbSkin without random draws.
 */

export interface OrbSkin {
  readonly name: string;
  readonly base: readonly [string, string, string, string];
  readonly rimLight: string;
  readonly slotBg: string;
  readonly innerShadow: string;
  readonly innerRim: string;
  readonly glow: string;
  readonly coreIris: string;
}

export type RgbTriple = readonly [number, number, number];

export interface OklchColor {
  readonly l: number;
  readonly c: number;
  readonly h: number;
}

const DEFAULT_ACCENT_RGB: RgbTriple = [16, 185, 129];
const MAX_COLOR_LITERAL_LENGTH = 32;

const SLOT_BG_LIGHTNESS = 0.08;
const SLOT_BG_CHROMA_RATIO = 0.06;
const MIN_IRIS_SLOT_CONTRAST = 4;
const IRIS_LIGHTNESS_STEP = 0.06;
const IRIS_LIGHTNESS_CEILING = 0.98;

const WEAK_ACCENT_LIGHTNESS = 0.82;
const WEAK_YELLOW_HUE_MIN = 85;
const WEAK_YELLOW_HUE_MAX = 145;
const WEAK_YELLOW_HUE_ROTATION = 30;

const BASE_STOP_LIGHTNESSES = [0.985, 0.955, 0.925, 0.895] as const;
const BASE_STOP_CHROMA_RATIOS = [0.1, 0.16, 0.22, 0.3] as const;

const TRANSIENT_STOP_LIGHTNESSES = [0.94, 0.88, 0.8, 0.7] as const;
const TRANSIENT_STOP_CHROMA_RATIOS = [0.35, 0.55, 0.75, 0.95] as const;

const TRANSIENT_WARM_STOP_LIGHTNESSES = [0.96, 0.87, 0.74, 0.58] as const;
const TRANSIENT_WARM_STOP_CHROMA_RATIOS = [0.2, 0.5, 0.85, 1.1] as const;

const WARM_HUE_ARC_MIN = 330;
const WARM_HUE_ARC_MAX = 85;

const TRANSIENT_INNER_RIM_ALPHA = 0.6;
const BASE_INNER_RIM_ALPHA = 0.35;

const RIM_LIGHT_LIGHTNESS = 0.99;
const RIM_LIGHT_CHROMA_RATIO = 0.04;
const RIM_LIGHT_CHROMA_CEILING = 0.015;

interface SkinDeriveProfile {
  readonly stopLightnesses: readonly number[];
  readonly stopChromaRatios: readonly number[];
  readonly innerRimAlpha: number;
}

const BASE_SKIN_PROFILE: SkinDeriveProfile = {
  stopLightnesses: BASE_STOP_LIGHTNESSES,
  stopChromaRatios: BASE_STOP_CHROMA_RATIOS,
  innerRimAlpha: BASE_INNER_RIM_ALPHA,
};

const TRANSIENT_COOL_SKIN_PROFILE: SkinDeriveProfile = {
  stopLightnesses: TRANSIENT_STOP_LIGHTNESSES,
  stopChromaRatios: TRANSIENT_STOP_CHROMA_RATIOS,
  innerRimAlpha: TRANSIENT_INNER_RIM_ALPHA,
};

const TRANSIENT_WARM_SKIN_PROFILE: SkinDeriveProfile = {
  stopLightnesses: TRANSIENT_WARM_STOP_LIGHTNESSES,
  stopChromaRatios: TRANSIENT_WARM_STOP_CHROMA_RATIOS,
  innerRimAlpha: TRANSIENT_INNER_RIM_ALPHA,
};

function isWarmHue(hue: number): boolean {
  return hue >= WARM_HUE_ARC_MIN || hue <= WARM_HUE_ARC_MAX;
}

export const CUSTOM_SKIN_FALLBACK_NAME = 'Custom Accent';

const CSS_NAMED_COLOR_HEX: Readonly<Record<string, string>> = {
  aliceblue: '#F0F8FF',
  aqua: '#00FFFF',
  aquamarine: '#7FFFD4',
  azure: '#F0FFFF',
  beige: '#F5F5DC',
  black: '#000000',
  blue: '#0000FF',
  blueviolet: '#8A2BE2',
  coral: '#FF7F50',
  crimson: '#DC143C',
  cyan: '#00FFFF',
  darkblue: '#00008B',
  darkcyan: '#008B8B',
  darkgray: '#A9A9A9',
  darkgreen: '#006400',
  darkorange: '#FF8C00',
  darkred: '#8B0000',
  deeppink: '#FF1493',
  deepskyblue: '#00BFFF',
  dimgray: '#696969',
  dodgerblue: '#1E90FF',
  emerald: '#10B981',
  gold: '#FFD700',
  gray: '#808080',
  green: '#008000',
  indigo: '#4B0082',
  magenta: '#FF00FF',
  orange: '#FFA500',
  purple: '#800080',
  red: '#FF0000',
  teal: '#008080',
  violet: '#EE82EE',
  white: '#FFFFFF',
  yellow: '#FFFF00',
};

export function parseColorLiteral(literal: string): RgbTriple | null {
  if (!literal || literal.length > MAX_COLOR_LITERAL_LENGTH) return null;
  const clean = literal.trim().toLowerCase();

  const named = CSS_NAMED_COLOR_HEX[clean];
  if (named) return parseHexColor(named);

  if (clean.startsWith('#')) return parseHexColor(clean);

  if (clean.startsWith('rgb')) {
    const match = clean.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/);
    if (!match) return null;
    const r = Math.min(255, Math.max(0, parseInt(match[1] ?? '0', 10)));
    const g = Math.min(255, Math.max(0, parseInt(match[2] ?? '0', 10)));
    const b = Math.min(255, Math.max(0, parseInt(match[3] ?? '0', 10)));
    return [r, g, b];
  }

  return null;
}

function parseHexColor(hex: string): RgbTriple | null {
  const raw = hex.replace(/^#/, '');
  if (raw.length === 3) {
    const r = parseInt((raw[0] ?? '0') + (raw[0] ?? '0'), 16);
    const g = parseInt((raw[1] ?? '0') + (raw[1] ?? '0'), 16);
    const b = parseInt((raw[2] ?? '0') + (raw[2] ?? '0'), 16);
    return isNaN(r) || isNaN(g) || isNaN(b) ? null : [r, g, b];
  }
  if (raw.length === 6) {
    const r = parseInt(raw.slice(0, 2), 16);
    const g = parseInt(raw.slice(2, 4), 16);
    const b = parseInt(raw.slice(4, 6), 16);
    return isNaN(r) || isNaN(g) || isNaN(b) ? null : [r, g, b];
  }
  return null;
}

function srgbToLinear(c: number): number {
  const norm = c / 255;
  return norm <= 0.04045 ? norm / 12.92 : Math.pow((norm + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c: number): number {
  const clamped = Math.min(1, Math.max(0, c));
  const srgb = clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return Math.round(srgb * 255);
}

export function rgbToOklch(rgb: RgbTriple): OklchColor {
  const r = srgbToLinear(rgb[0]);
  const g = srgbToLinear(rgb[1]);
  const b = srgbToLinear(rgb[2]);

  const l_ = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m_ = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s_ = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  const l = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const b_val = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  const c = Math.sqrt(a * a + b_val * b_val);
  let h = (Math.atan2(b_val, a) * 180) / Math.PI;
  if (h < 0) h += 360;

  return { l, c, h };
}

export function oklchToRgb(l: number, c: number, h: number): RgbTriple {
  const hRad = (h * Math.PI) / 180;
  const a = c * Math.cos(hRad);
  const b = c * Math.sin(hRad);

  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;

  const l3 = l_ * l_ * l_;
  const m3 = m_ * m_ * m_;
  const s3 = s_ * s_ * s_;

  const r = 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
  const g = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
  const b_val = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3;

  return [linearToSrgb(r), linearToSrgb(g), linearToSrgb(b_val)];
}

function rgbToHex(rgb: RgbTriple): string {
  const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
}

function oklchToHex(l: number, c: number, h: number): string {
  return rgbToHex(oklchToRgb(l, c, h));
}

function luminanceOfRgb(rgb: RgbTriple): number {
  return (
    0.2126 * srgbToLinear(rgb[0]) +
    0.7152 * srgbToLinear(rgb[1]) +
    0.0722 * srgbToLinear(rgb[2])
  );
}

function contrastRatioRgb(foreground: RgbTriple, background: RgbTriple): number {
  const first = luminanceOfRgb(foreground) + 0.05;
  const second = luminanceOfRgb(background) + 0.05;
  return Math.max(first, second) / Math.min(first, second);
}

export function contrastRatio(foreground: string, background: string): number {
  const front = parseColorLiteral(foreground);
  const back = parseColorLiteral(background);
  if (!front || !back) return 1;
  return contrastRatioRgb(front, back);
}

export function isValidOrbSkinShape(value: unknown): value is OrbSkin {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  const scalarFields = ['name', 'rimLight', 'slotBg', 'innerShadow', 'innerRim', 'glow', 'coreIris'];
  if (
    scalarFields.some((field) => typeof candidate[field] !== 'string' || (candidate[field] as string).length === 0)
  ) {
    return false;
  }
  const base = candidate.base;
  if (
    !Array.isArray(base) ||
    base.length !== 4 ||
    base.some((stop) => typeof stop !== 'string' || stop.length === 0)
  ) {
    return false;
  }
  return true;
}

function resolveSkinLabel(name: string | undefined): string {
  const trimmed = name?.trim();
  return trimmed ? trimmed : CUSTOM_SKIN_FALLBACK_NAME;
}

export function generateSkinFromColor(accentHex: string, name?: string): OrbSkin {
  return deriveSkinFromColor(accentHex, name, BASE_SKIN_PROFILE);
}

export function generateTransientSkinFromColor(accentHex: string, name?: string): OrbSkin {
  const accentRgb = parseColorLiteral(accentHex) ?? DEFAULT_ACCENT_RGB;
  const accent = rgbToOklch(accentRgb);
  const weakYellowRotated =
    accent.l >= WEAK_ACCENT_LIGHTNESS &&
    accent.h >= WEAK_YELLOW_HUE_MIN &&
    accent.h <= WEAK_YELLOW_HUE_MAX;
  const effectiveHue = weakYellowRotated
    ? (accent.h - WEAK_YELLOW_HUE_ROTATION + 360) % 360
    : accent.h;
  const profile = isWarmHue(effectiveHue) ? TRANSIENT_WARM_SKIN_PROFILE : TRANSIENT_COOL_SKIN_PROFILE;
  return deriveSkinFromColor(accentHex, name, profile);
}

function deriveSkinFromColor(
  accentHex: string,
  name: string | undefined,
  profile: SkinDeriveProfile,
): OrbSkin {
  const accentRgb = parseColorLiteral(accentHex) ?? DEFAULT_ACCENT_RGB;
  const accent = rgbToOklch(accentRgb);

  const needsHueRotation =
    accent.l >= WEAK_ACCENT_LIGHTNESS &&
    accent.h >= WEAK_YELLOW_HUE_MIN &&
    accent.h <= WEAK_YELLOW_HUE_MAX;
  const deriveHue = needsHueRotation
    ? (accent.h - WEAK_YELLOW_HUE_ROTATION + 360) % 360
    : accent.h;

  const slotBg = oklchToHex(SLOT_BG_LIGHTNESS, accent.c * SLOT_BG_CHROMA_RATIO, deriveHue);
  const slotRgb = parseColorLiteral(slotBg) ?? DEFAULT_ACCENT_RGB;

  let irisLightness = accent.l;
  let irisRgb = oklchToRgb(irisLightness, accent.c, deriveHue);
  while (
    contrastRatioRgb(irisRgb, slotRgb) < MIN_IRIS_SLOT_CONTRAST &&
    irisLightness < IRIS_LIGHTNESS_CEILING
  ) {
    irisLightness = Math.min(IRIS_LIGHTNESS_CEILING, irisLightness + IRIS_LIGHTNESS_STEP);
    irisRgb = oklchToRgb(irisLightness, accent.c, deriveHue);
  }

  const base = profile.stopLightnesses.map((stopLightness, index) => {
    const ratio = profile.stopChromaRatios[index] ?? 0.1;
    return oklchToHex(stopLightness, accent.c * ratio, deriveHue);
  }) as unknown as readonly [string, string, string, string];

  return {
    name: resolveSkinLabel(name),
    base: [base[0], base[1], base[2], base[3]],
    rimLight: oklchToHex(
      RIM_LIGHT_LIGHTNESS,
      Math.min(accent.c * RIM_LIGHT_CHROMA_RATIO, RIM_LIGHT_CHROMA_CEILING),
      deriveHue,
    ),
    slotBg,
    innerShadow: 'rgba(0, 0, 0, 0.5)',
    innerRim: `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, ${profile.innerRimAlpha})`,
    glow: rgbToHex(accentRgb),
    coreIris: `rgba(${irisRgb[0]}, ${irisRgb[1]}, ${irisRgb[2]}, 0.8)`,
  };
}
