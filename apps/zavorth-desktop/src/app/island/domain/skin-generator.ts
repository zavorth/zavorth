import type { OrbSkin } from '../../../../../../packages/mascot-engine/src/index';

/**
 * Sentinel skin deck generator — deterministic OKLCH derivation.
 *
 * Every accent color (hex, CSS named color, or rgb() literal) resolves to a
 * complete OrbSkin without a single random draw: same input, same skin,
 * across sessions. Parsing is fail-closed: any malformed, hostile, or simply
 * unknown input silently yields `null` (or the neutral system accent when a
 * full skin is requested) — never an exception, never a broken orb.
 */

export type RgbTriple = readonly [number, number, number];

export interface OklchColor {
  l: number;
  c: number;
  h: number;
}

const DEFAULT_ACCENT_RGB: RgbTriple = [16, 185, 129];

/** Hard ceiling for any color literal: hostile inputs are rejected by size. */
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

/**
 * Transient profile: while a capability holds the wheel the orb must read as
 * that color from across the room — clearly tinted ceramic, never a flat
 * solid fill. Stops keep a descending lightness gradient and share the accent
 * hue; only chroma courage and depth change versus the resting deck profile.
 */
const TRANSIENT_STOP_LIGHTNESSES = [0.94, 0.88, 0.8, 0.7] as const;
const TRANSIENT_STOP_CHROMA_RATIOS = [0.35, 0.55, 0.75, 0.95] as const;

/**
 * Warm-hue reinforcement (operator débito 1): oranges/reds/ambers read washed
 * out at near-white lightness because sRGB gives hot hues little chroma
 * headroom up there. Warm accents therefore derive from a deeper, bolder
 * ramp — lower stops keep far more gamut headroom, so the same hue survives
 * the clamp with real saturation instead of washing toward cream. Ratios
 * intentionally shoot to ~1.15× the accent chroma: the gamut clamp caps the
 * result in-gamut while preserving hue and lightness (no yellow/white drift).
 */
const TRANSIENT_WARM_STOP_LIGHTNESSES = [0.8, 0.71, 0.64, 0.57] as const;
const TRANSIENT_WARM_STOP_CHROMA_RATIOS = [0.55, 0.75, 0.95, 1.15] as const;
/** OKLCH hue arc treated as warm: reds, oranges, ambers, warm magentas. */
const WARM_HUE_ARC_MIN = 330;
const WARM_HUE_ARC_MAX = 85;

const TRANSIENT_INNER_RIM_ALPHA = 0.6;
const BASE_INNER_RIM_ALPHA = 0.35;

const RIM_LIGHT_LIGHTNESS = 0.99;
const RIM_LIGHT_CHROMA_RATIO = 0.04;
const RIM_LIGHT_CHROMA_CEILING = 0.015;

interface SkinDeriveProfile {
  stopLightnesses: readonly number[];
  stopChromaRatios: readonly number[];
  innerRimAlpha: number;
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

// ── Color parsing & formatting ─────────────────────────────────────────────

/**
 * Authored map of the canonical CSS named colors (CSS Color Module Level 4
 * keyword set). Keys are lowercase; the `grey` spellings are normalized onto
 * the `gray` entries at lookup time. Values are 6-digit hex strings.
 */
const CSS_NAMED_COLOR_HEX: Readonly<Record<string, string>> = {
  aliceblue: '#F0F8FF',
  antiquewhite: '#FAEBD7',
  aqua: '#00FFFF',
  aquamarine: '#7FFFD4',
  azure: '#F0FFFF',
  beige: '#F5F5DC',
  bisque: '#FFE4C4',
  black: '#000000',
  blanchedalmond: '#FFEBCD',
  blue: '#0000FF',
  blueviolet: '#8A2BE2',
  brown: '#A52A2A',
  burlywood: '#DEB887',
  cadetblue: '#5F9EA0',
  chartreuse: '#7FFF00',
  chocolate: '#D2691E',
  coral: '#FF7F50',
  cornflowerblue: '#6495ED',
  cornsilk: '#FFF8DC',
  crimson: '#DC143C',
  cyan: '#00FFFF',
  darkblue: '#00008B',
  darkcyan: '#008B8B',
  darkgoldenrod: '#B8860B',
  darkgray: '#A9A9A9',
  darkgreen: '#006400',
  darkkhaki: '#BDB76B',
  darkmagenta: '#8B008B',
  darkolivegreen: '#556B2F',
  darkorange: '#FF8C00',
  darkorchid: '#9932CC',
  darkred: '#8B0000',
  darksalmon: '#E9967A',
  darkseagreen: '#8FBC8F',
  darkslateblue: '#483D8B',
  darkslategray: '#2F4F4F',
  darkturquoise: '#00CED1',
  darkviolet: '#9400D3',
  deeppink: '#FF1493',
  deepskyblue: '#00BFFF',
  dimgray: '#696969',
  dodgerblue: '#1E90FF',
  firebrick: '#B22222',
  floralwhite: '#FFFAF0',
  forestgreen: '#228B22',
  fuchsia: '#FF00FF',
  gainsboro: '#DCDCDC',
  ghostwhite: '#F8F8FF',
  gold: '#FFD700',
  goldenrod: '#DAA520',
  gray: '#808080',
  green: '#008000',
  greenyellow: '#ADFF2F',
  honeydew: '#F0FFF0',
  hotpink: '#FF69B4',
  indianred: '#CD5C5C',
  indigo: '#4B0082',
  ivory: '#FFFFF0',
  khaki: '#F0E68C',
  lavender: '#E6E6FA',
  lavenderblush: '#FFF0F5',
  lawngreen: '#7CFC00',
  lemonchiffon: '#FFFACD',
  lightblue: '#ADD8E6',
  lightcoral: '#F08080',
  lightcyan: '#E0FFFF',
  lightgoldenrodyellow: '#FAFAD2',
  lightgray: '#D3D3D3',
  lightgreen: '#90EE90',
  lightpink: '#FFB6C1',
  lightsalmon: '#FFA07A',
  lightseagreen: '#20B2AA',
  lightskyblue: '#87CEFA',
  lightslategray: '#778899',
  lightsteelblue: '#B0C4DE',
  lightyellow: '#FFFFE0',
  lime: '#00FF00',
  limegreen: '#32CD32',
  linen: '#FAF0E6',
  magenta: '#FF00FF',
  maroon: '#800000',
  mediumaquamarine: '#66CDAA',
  mediumblue: '#0000CD',
  mediumorchid: '#BA55D3',
  mediumpurple: '#9370DB',
  mediumseagreen: '#3CB371',
  mediumslateblue: '#7B68EE',
  mediumspringgreen: '#00FA9A',
  mediumturquoise: '#48D1CC',
  mediumvioletred: '#C71585',
  midnightblue: '#191970',
  mintcream: '#F5FFFA',
  mistyrose: '#FFE4E1',
  moccasin: '#FFE4B5',
  navajowhite: '#FFDEAD',
  navy: '#000080',
  oldlace: '#FDF5E6',
  olive: '#808000',
  olivedrab: '#6B8E23',
  orange: '#FFA500',
  orangered: '#FF4500',
  orchid: '#DA70D6',
  palegoldenrod: '#EEE8AA',
  palegreen: '#98FB98',
  paleturquoise: '#AFEEEE',
  palevioletred: '#DB7093',
  papayawhip: '#FFEFD5',
  peachpuff: '#FFDAB9',
  peru: '#CD853F',
  pink: '#FFC0CB',
  plum: '#DDA0DD',
  powderblue: '#B0E0E6',
  purple: '#800080',
  rebeccapurple: '#663399',
  red: '#FF0000',
  rosybrown: '#BC8F8F',
  royalblue: '#4169E1',
  saddlebrown: '#8B4513',
  salmon: '#FA8072',
  sandybrown: '#F4A460',
  seagreen: '#2E8B57',
  seashell: '#FFF5EE',
  sienna: '#A0522D',
  silver: '#C0C0C0',
  skyblue: '#87CEEB',
  slateblue: '#6A5ACD',
  slategray: '#708090',
  snow: '#FFFAFA',
  springgreen: '#00FF7F',
  steelblue: '#4682B4',
  tan: '#D2B48C',
  teal: '#008080',
  thistle: '#D8BFD8',
  tomato: '#FF6347',
  turquoise: '#40E0D0',
  violet: '#EE82EE',
  wheat: '#F5DEB3',
  white: '#FFFFFF',
  whitesmoke: '#F5F5F5',
  yellow: '#FFFF00',
  yellowgreen: '#9ACD32',
};

function hexDigitsToRgb(digits: string): RgbTriple {
  const numeric = parseInt(digits, 16);
  return [(numeric >> 16) & 255, (numeric >> 8) & 255, numeric & 255];
}

const CSS_NAMED_COLORS: Readonly<Record<string, RgbTriple>> = Object.fromEntries(
  Object.entries(CSS_NAMED_COLOR_HEX).map(([name, hex]) => [name, hexDigitsToRgb(hex.slice(1))]),
);

/**
 * Fail-closed color literal parser. Accepted forms (documented contract):
 *
 *  - Hex `#RGB` / `#RRGGBB`, with or without the leading `#` — bare hex digits
 *    never collide with the named or functional forms, and both were
 *    historically accepted, so the parser stays tolerant here.
 *  - Canonical CSS named colors (authored map above), case-insensitive, with
 *    the `grey` spelling normalized onto the `gray` entries.
 *  - `rgb()` / `rgba()` with integer channels and an optional 0–1 alpha
 *    (alpha is ignored — the orb is opaque). Out-of-range channels are
 *    clamped like CSS does. Only the comma syntax is accepted.
 *
 * Anything else — empty input, oversized input, injection payloads
 * (`javascript:...`), stray `;`/braces, exotic unicode, malformed functional
 * syntax — returns `null` silently. This function never throws.
 */
export function parseColorLiteral(literal: string): RgbTriple | null {
  try {
    if (typeof literal !== 'string') return null;
    const value = literal.trim();
    if (value.length === 0 || value.length > MAX_COLOR_LITERAL_LENGTH) return null;

    const hexMatch = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(value);
    if (hexMatch) {
      const digits = hexMatch[1];
      const expanded = digits.length === 3 ? digits.split('').map((ch) => ch + ch).join('') : digits;
      return hexDigitsToRgb(expanded);
    }

    const named = CSS_NAMED_COLORS[value.toLowerCase().replace(/grey/g, 'gray')];
    if (named) return named;

    const rgbaMatch =
      /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*(0(?:\.\d*)?|1(?:\.0*)?)\s*)?\)$/i.exec(value);
    if (rgbaMatch) {
      const channel = (raw: string): number => Math.max(0, Math.min(255, parseInt(raw, 10)));
      return [channel(rgbaMatch[1]), channel(rgbaMatch[2]), channel(rgbaMatch[3])];
    }
    return null;
  } catch {
    // Absolute fail-closed guarantee: no input can break the island.
    return null;
  }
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

/**
 * Deterministic color → OrbSkin derivation. An unparseable accent falls back
 * to the neutral system accent (emerald family) silently — the caller never
 * has to defend against a broken skin.
 */
export function generateSkinFromColor(accentHex: string, name?: string): OrbSkin {
  return deriveSkinFromColor(accentHex, name, BASE_SKIN_PROFILE);
}

/**
 * Transient context skin: the same deterministic derivation through the vivid
 * profile. Called only for `setTransientContext` overlays — the resting deck
 * always uses `generateSkinFromColor`.
 */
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

function deriveSkinFromColor(accentHex: string, name: string | undefined, profile: SkinDeriveProfile): OrbSkin {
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

  const base = profile.stopLightnesses.map((stopLightness, index) =>
    oklchToHex(stopLightness, accent.c * profile.stopChromaRatios[index], deriveHue),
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
    innerRim: `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, ${profile.innerRimAlpha})`,
    glow: rgbToHex(accentRgb),
    coreIris: `rgba(${irisRgb[0]}, ${irisRgb[1]}, ${irisRgb[2]}, 0.8)`,
  };
}
