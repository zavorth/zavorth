import type { OrbSkin } from '../../../../../../packages/mascot-engine/src/index';

/**
 * Sentinel skin deck generator — deterministic OKLCH derivation.
 *
 * Every accent (hex color or semantic name) resolves to a complete OrbSkin
 * without a single random draw: same input, same skin, across sessions.
 */

export type RgbTriple = readonly [number, number, number];

export interface OklchColor {
  l: number;
  c: number;
  h: number;
}

const DEFAULT_ACCENT_RGB: RgbTriple = [16, 185, 129];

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

const RIM_LIGHT_LIGHTNESS = 0.99;
const RIM_LIGHT_CHROMA_RATIO = 0.04;
const RIM_LIGHT_CHROMA_CEILING = 0.015;

const FALLBACK_NAME_LIGHTNESS = 0.65;
const FALLBACK_NAME_CHROMA = 0.16;

export const CUSTOM_SKIN_FALLBACK_NAME = 'Custom Accent';

// ── Color parsing & formatting ─────────────────────────────────────────────

export function parseColorLiteral(literal: string): RgbTriple | null {
  const value = literal.trim();
  const hexMatch = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(value);
  if (hexMatch) {
    const digits = hexMatch[1];
    const expanded = digits.length === 3 ? digits.split('').map((ch) => ch + ch).join('') : digits;
    const numeric = parseInt(expanded, 16);
    return [(numeric >> 16) & 255, (numeric >> 8) & 255, numeric & 255];
  }

  const rgbaMatch = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/.exec(value);
  if (rgbaMatch) {
    const channel = (index: 1 | 2 | 3): number =>
      Math.max(0, Math.min(255, Number(rgbaMatch[index])));
    return [channel(1), channel(2), channel(3)];
  }
  return null;
}

export function rgbToHex(rgb: RgbTriple): string {
  const channel = (value: number): string =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${channel(rgb[0])}${channel(rgb[1])}${channel(rgb[2])}`;
}

// ── OKLab / OKLCH conversions (Björn Ottosson's reference matrices) ────────

function srgbToLinearChannel(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgbChannel(value: number): number {
  const v = Math.max(0, Math.min(1, value));
  const c = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(1, c));
}

export function rgbToOklch(rgb: RgbTriple): OklchColor {
  const r = srgbToLinearChannel(rgb[0]);
  const g = srgbToLinearChannel(rgb[1]);
  const b = srgbToLinearChannel(rgb[2]);

  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bAxis = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  const chroma = Math.sqrt(a * a + bAxis * bAxis);
  let hue = (Math.atan2(bAxis, a) * 180) / Math.PI;
  if (hue < 0) hue += 360;
  return { l: lightness, c: chroma, h: hue };
}

function oklchToLinearRgb(lightness: number, chroma: number, hueDegrees: number): number[] {
  const hueRad = (hueDegrees * Math.PI) / 180;
  const a = Math.cos(hueRad) * chroma;
  const b = Math.sin(hueRad) * chroma;

  const l = Math.pow(lightness + 0.3963377774 * a + 0.2158037573 * b, 3);
  const m = Math.pow(lightness - 0.1055613458 * a - 0.0638541728 * b, 3);
  const s = Math.pow(lightness - 0.0894841775 * a - 1.291485548 * b, 3);

  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function linearRgbInGamut(linear: readonly number[]): boolean {
  return linear.every((v) => v >= -1e-4 && v <= 1 + 1e-4);
}

function oklchToLinearRgbInGamut(lightness: number, chroma: number, hueDegrees: number): number[] {
  const direct = oklchToLinearRgb(lightness, chroma, hueDegrees);
  if (linearRgbInGamut(direct)) return direct;

  let low = 0;
  let high = chroma;
  for (let i = 0; i < 14; i++) {
    const mid = (low + high) / 2;
    if (linearRgbInGamut(oklchToLinearRgb(lightness, mid, hueDegrees))) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return oklchToLinearRgb(lightness, low, hueDegrees);
}

export function oklchToRgb(lightness: number, chroma: number, hueDegrees: number): RgbTriple {
  const linear = oklchToLinearRgbInGamut(lightness, chroma, hueDegrees);
  return [
    Math.round(linearToSrgbChannel(linear[0]) * 255),
    Math.round(linearToSrgbChannel(linear[1]) * 255),
    Math.round(linearToSrgbChannel(linear[2]) * 255),
  ];
}

export function oklchToHex(lightness: number, chroma: number, hueDegrees: number): string {
  return rgbToHex(oklchToRgb(lightness, chroma, hueDegrees));
}

// ── WCAG contrast ─────────────────────────────────────────────────────────

function luminanceOfRgb(rgb: RgbTriple): number {
  return (
    0.2126 * srgbToLinearChannel(rgb[0]) +
    0.7152 * srgbToLinearChannel(rgb[1]) +
    0.0722 * srgbToLinearChannel(rgb[2])
  );
}

function contrastRatioRgb(foreground: RgbTriple, background: RgbTriple): number {
  const first = luminanceOfRgb(foreground) + 0.05;
  const second = luminanceOfRgb(background) + 0.05;
  return Math.max(first, second) / Math.min(first, second);
}

export function relativeLuminance(colorLiteral: string): number {
  const rgb = parseColorLiteral(colorLiteral);
  return rgb ? luminanceOfRgb(rgb) : 0;
}

export function contrastRatio(foreground: string, background: string): number {
  const front = parseColorLiteral(foreground);
  const back = parseColorLiteral(background);
  if (!front || !back) return 1;
  return contrastRatioRgb(front, back);
}

// ── Skin shape validation ─────────────────────────────────────────────────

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

// ── Color-to-skin generation ──────────────────────────────────────────────

function resolveSkinLabel(name: string | undefined): string {
  const trimmed = name?.trim();
  return trimmed ? trimmed : CUSTOM_SKIN_FALLBACK_NAME;
}

export function generateSkinFromColor(accentHex: string, name?: string): OrbSkin {
  const accentRgb = parseColorLiteral(accentHex) ?? DEFAULT_ACCENT_RGB;
  const accent = rgbToOklch(accentRgb);

  // High-lightness yellows wash out against the white ceramic body, so the
  // derived fields lean toward amber while the glow keeps the exact accent.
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

  const base = BASE_STOP_LIGHTNESSES.map((stopLightness, index) =>
    oklchToHex(stopLightness, accent.c * BASE_STOP_CHROMA_RATIOS[index], deriveHue),
  ) as [string, string, string, string];

  return {
    name: resolveSkinLabel(name),
    base,
    rimLight: oklchToHex(
      RIM_LIGHT_LIGHTNESS,
      Math.min(accent.c * RIM_LIGHT_CHROMA_RATIO, RIM_LIGHT_CHROMA_CEILING),
      deriveHue,
    ),
    slotBg,
    innerShadow: 'rgba(0, 0, 0, 0.5)',
    innerRim: `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, 0.35)`,
    glow: rgbToHex(accentRgb),
    coreIris: `rgba(${irisRgb[0]}, ${irisRgb[1]}, ${irisRgb[2]}, 0.8)`,
  };
}

// ── Name-to-skin resolution ───────────────────────────────────────────────

// Keys are pre-normalized: lowercase, accents stripped.
export const SKIN_NAME_ANCHORS: Readonly<Record<string, string>> = {
  brasa: '#FF6B35',
  vulcao: '#F97316',
  magma: '#EA580C',
  fogo: '#EF4444',
  rubi: '#E11D48',
  vinho: '#9F1239',
  rosa: '#EC4899',
  coral: '#FB7185',
  dragao: '#B91C1C',
  ambar: '#F59E0B',
  mel: '#EAB308',
  girassol: '#FACC15',
  sol: '#FDE047',
  areia: '#DDB892',
  terra: '#A16207',
  folha: '#84CC16',
  limao: '#A3E635',
  musgo: '#65A30D',
  floresta: '#15803D',
  jade: '#10B981',
  esmeralda: '#059669',
  menta: '#6EE7B7',
  oceano: '#0EA5E9',
  marinho: '#0369A1',
  ceu: '#38BDF8',
  gelo: '#BAE6FD',
  lagoa: '#14B8A6',
  sirene: '#2DD4BF',
  neon: '#22D3EE',
  laser: '#06B6D4',
  cobalto: '#2563EB',
  safira: '#1D4ED8',
  azul: '#3B82F6',
  aurora: '#7C3AED',
  violeta: '#8B5CF6',
  ametista: '#A78BFA',
  lavanda: '#C4B5FD',
  nebulosa: '#6366F1',
  cosmos: '#312E81',
  fucsia: '#D946EF',
  plasma: '#F0ABFC',
  meianoite: '#1E293B',
  grafite: '#4B5563',
  neblina: '#94A3B8',
  nevoa: '#CBD5E1',
  nuvem: '#F1F5F9',
  prata: '#C0C7D0',
  lua: '#E2E8F0',
  obsidiana: '#1F2937',
  sombra: '#0F172A',
};

export function normalizeSkinName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function hashSkinName(normalized: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i++) {
    hash = Math.imul(hash ^ normalized.charCodeAt(i), 0x01000193);
  }
  return hash >>> 0;
}

export function resolveSkinByName(name: string): OrbSkin {
  const trimmed = name.trim();
  const normalized = normalizeSkinName(trimmed);
  const anchor = SKIN_NAME_ANCHORS[normalized];
  if (anchor) {
    return generateSkinFromColor(anchor, trimmed || normalized);
  }

  const hash = hashSkinName(normalized);
  const fallbackHex = oklchToHex(FALLBACK_NAME_LIGHTNESS, FALLBACK_NAME_CHROMA, hash % 360);
  return generateSkinFromColor(fallbackHex, trimmed || undefined);
}
