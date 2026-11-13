/**
 * Colour primitives for the theme engine.
 *
 * Two spaces live here, and each earns its place:
 *
 *   - sRGB, for measuring. Contrast and luminance are defined on gamma-encoded
 *     channels, so a measurement has to happen there.
 *   - OKLab, for deriving. A colour that moves toward another colour has to
 *     keep its hue; a lerp on gamma-encoded channels bends it, and a saturated
 *     blue mixed toward white lands as lavender.
 *
 * Everything returns `null` for an unparseable input rather than a guess. A
 * silent zero turns "cannot measure" into "measured as black", and a theme
 * that cannot be measured must fall back to the default palette, not paint a
 * lie.
 */

/** An sRGB colour as three 0-255 channels. */
export type Rgb = readonly [number, number, number];

const HEX6_RE = /^#?([0-9a-f]{6})$/i;
const HEX3_RE = /^#?([0-9a-f]{3})$/i;
const RGB_FN_RE = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i;

function clampChannel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

/** Parses `#rgb`, `#rrggbb` or `rgb(r,g,b)`. Null for anything else. */
export function parseColor(input: string): Rgb | null {
  const value = input.trim();

  const hex6 = HEX6_RE.exec(value);
  if (hex6) {
    const packed = Number.parseInt(hex6[1] as string, 16);
    return [(packed >> 16) & 0xff, (packed >> 8) & 0xff, packed & 0xff];
  }

  const hex3 = HEX3_RE.exec(value);
  if (hex3) {
    const digits = hex3[1] as string;
    return [
      Number.parseInt(digits[0]! + digits[0]!, 16),
      Number.parseInt(digits[1]! + digits[1]!, 16),
      Number.parseInt(digits[2]! + digits[2]!, 16),
    ];
  }

  const rgb = RGB_FN_RE.exec(value);
  if (rgb) {
    return [clampChannel(Number(rgb[1])), clampChannel(Number(rgb[2])), clampChannel(Number(rgb[3]))];
  }

  return null;
}

/** Renders an sRGB triple as `#rrggbb`. */
export function toHex(rgb: Rgb): string {
  return `#${rgb.map((channel) => clampChannel(channel).toString(16).padStart(2, '0')).join('')}`;
}

/** Renders an sRGB triple as the CSS `rgb(r g b)` form. */
export function toRgbString(rgb: Rgb): string {
  return `rgb(${rgb.map((channel) => clampChannel(channel)).join(' ')})`;
}

/** Renders a colour with an alpha channel as the CSS `rgb(r g b / a)` form. */
export function withAlpha(color: string, alpha: number): string {
  const rgb = parseColor(color);
  if (rgb === null) return color;
  return `${toRgbString(rgb)} / ${Math.round(alpha * 1000) / 1000}`;
}

/** WCAG relative luminance in [0,1]. Null when the colour cannot be parsed. */
export function relativeLuminance(color: string): number | null {
  const rgb = parseColor(color);
  if (rgb === null) return null;

  const channel = (value: number): number => {
    const normalized = value / 255;
    return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  };

  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
}

/** WCAG contrast ratio between two colours (1-21). Null when unmeasurable. */
export function contrastRatio(a: string, b: string): number | null {
  const first = relativeLuminance(a);
  const second = relativeLuminance(b);
  if (first === null || second === null) return null;

  const high = first >= second ? first : second;
  const low = first >= second ? second : first;
  return (high + 0.05) / (low + 0.05);
}

/**
 * The readable ink for a background: whichever candidate measures better.
 *
 * Splitting on a luminance threshold gets mid-lightness accents wrong in the
 * direction that matters — white on a mid green can fail AA while near-black
 * clears it easily. Two candidates is a cheap enough search to just measure.
 */
export function readableOn(background: string, inks: readonly [string, ...string[]] = ['#000000', '#ffffff']): string {
  let best = inks[inks.length - 1] as string;
  let bestRatio = -1;

  for (const ink of inks) {
    const ratio = contrastRatio(background, ink);
    if (ratio !== null && ratio >= bestRatio) {
      best = ink;
      bestRatio = ratio;
    }
  }

  return best;
}

// ─── OKLab ───────────────────────────────────────────────────────────────────

function linearize(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function delinearize(channel: number): number {
  return channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055;
}

/** Perceptual lightness 0..1, chroma and hue in degrees. */
export interface Oklch {
  readonly l: number;
  readonly c: number;
  readonly h: number;
}

/** 0-255 sRGB triple to OKLab `[L, a, b]`. */
export function rgbToOklab(rgb: readonly [number, number, number]): [number, number, number] {
  const [r, g, b] = rgb.map((value) => linearize(value / 255)) as [number, number, number];
  const long = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const medium = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const short = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  return [
    0.2104542553 * long + 0.793617785 * medium - 0.0040720468 * short,
    1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short,
    0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short,
  ];
}

/** OKLab `[L, a, b]` to a 0-255 sRGB triple, gamut-fitted. */
export function oklabToRgb(lab: readonly [number, number, number]): Rgb {
  const [okL, okA, okB] = lab;
  const long = (okL + 0.3963377774 * okA + 0.2158037573 * okB) ** 3;
  const medium = (okL - 0.1055613458 * okA - 0.0638541728 * okB) ** 3;
  const short = (okL - 0.0894841775 * okA - 1.291485548 * okB) ** 3;

  const raw: [number, number, number] = [
    4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
  ];

  return [
    clampChannel(delinearize(Math.max(0, Math.min(1, raw[0]))) * 255),
    clampChannel(delinearize(Math.max(0, Math.min(1, raw[1]))) * 255),
    clampChannel(delinearize(Math.max(0, Math.min(1, raw[2]))) * 255),
  ];
}

/** Reads a colour as OKLCH. Null when it cannot be parsed. */
export function hexToOklch(color: string): Oklch | null {
  const rgb = parseColor(color);
  if (rgb === null) return null;

  const [okL, okA, okB] = rgbToOklab(rgb);
  return {
    l: okL,
    c: Math.hypot(okA, okB),
    h: ((Math.atan2(okB, okA) * 180) / Math.PI + 360) % 360,
  };
}

function oklchToRgbRaw({ l, c, h }: Oklch): [number, number, number] {
  const radians = (h * Math.PI) / 180;
  const okA = c * Math.cos(radians);
  const okB = c * Math.sin(radians);

  const long = (l + 0.3963377774 * okA + 0.2158037573 * okB) ** 3;
  const medium = (l - 0.1055613458 * okA - 0.0638541728 * okB) ** 3;
  const short = (l - 0.0894841775 * okA - 1.291485548 * okB) ** 3;

  return [
    4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
  ];
}

function inSrgbGamut(rgb: readonly number[]): boolean {
  return rgb.every((channel) => channel >= -0.001 && channel <= 1.001);
}

/** Renders a linear-light 0..1 triplet as an sRGB hex. */
function rawToHex(rgb: readonly [number, number, number]): string {
  return toHex([
    clampChannel(delinearize(Math.max(0, Math.min(1, rgb[0]))) * 255),
    clampChannel(delinearize(Math.max(0, Math.min(1, rgb[1]))) * 255),
    clampChannel(delinearize(Math.max(0, Math.min(1, rgb[2]))) * 255),
  ]);
}

/**
 * Renders an OKLCH colour as hex, reducing chroma until it fits sRGB.
 *
 * Clipping the channels instead would shift hue and lightness — a saturated
 * blue clips to a different blue. Binary-searching chroma keeps the hue and
 * the perceived lightness, and only gives up the colourfulness the display
 * cannot show.
 */
export function oklchToHex(color: Oklch): string {
  if (inSrgbGamut(oklchToRgbRaw(color))) {
    return rawToHex(oklchToRgbRaw(color));
  }

  let low = 0;
  let high = color.c;

  for (let attempt = 0; attempt < 24; attempt += 1) {
    const middle = (low + high) / 2;
    if (inSrgbGamut(oklchToRgbRaw({ ...color, c: middle }))) {
      low = middle;
    } else {
      high = middle;
    }
  }

  return rawToHex(oklchToRgbRaw({ ...color, c: low }));
}

/** Largest in-gamut chroma for a lightness and hue. */
export function maxChroma(l: number, h: number): number {
  let low = 0;
  let high = 0.4;

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const middle = (low + high) / 2;
    if (inSrgbGamut(oklchToRgbRaw({ l, c: middle, h }))) {
      low = middle;
    } else {
      high = middle;
    }
  }

  return low;
}

/** Signed shortest angular distance from one hue to another, in degrees. */
export function hueDelta(from: number, to: number): number {
  return ((to - from + 540) % 360) - 180;
}

/**
 * Blends two colours in OKLab — the hue-stable counterpart to an sRGB lerp.
 *
 * Use this for anything derived from a brand seed: the result reads as a
 * paler or deeper version of the seed rather than as a different colour.
 */
export function mixOklab(a: string, b: string, amount: number): string {
  const first = parseColor(a);
  const second = parseColor(b);
  if (first === null || second === null) return a;

  const firstLab = rgbToOklab(first);
  const secondLab = rgbToOklab(second);
  const t = Math.min(1, Math.max(0, amount));

  return toHex(
    oklabToRgb([
      firstLab[0] + (secondLab[0] - firstLab[0]) * t,
      firstLab[1] + (secondLab[1] - firstLab[1]) * t,
      firstLab[2] + (secondLab[2] - firstLab[2]) * t,
    ]),
  );
}

/**
 * Moves a colour toward a target by a fraction of the lightness range.
 *
 * `amount` of 0 leaves the colour alone; 1 reaches the pole (pure white or
 * pure black). Negative amounts move the other way.
 */
export function shade(color: string, amount: number): string {
  const lch = hexToOklch(color);
  if (lch === null) return color;

  const target = amount >= 0 ? 1 : 0;
  const next = lch.l + (target - lch.l) * Math.min(1, Math.abs(amount));

  return oklchToHex({ ...lch, l: Math.max(0, Math.min(1, next)) });
}

/**
 * Makes a colour clear a contrast ratio against a backdrop by moving its
 * lightness only.
 *
 * Blending toward white or black instead drags chroma down with it — a brand
 * colour mixed 30% toward white to pass AA on a dark surface loses a third of
 * its colourfulness and reads washed. Walking OKLCH lightness keeps hue and
 * chroma intact, so a brand colour stays recognisably itself.
 */
export function ensureContrastOklch(color: string, backdrop: string, minimum: number): string {
  const ratio = contrastRatio(color, backdrop);
  if (ratio === null || ratio >= minimum) return color;

  const lch = hexToOklch(color);
  if (lch === null) return color;

  const lighten = (relativeLuminance(backdrop) ?? 0) < 0.5;
  let best = color;

  for (let step = 1; step <= 40; step += 1) {
    const l = lch.l + (lighten ? step : -step) * 0.02;
    if (l <= 0 || l >= 1) break;

    best = oklchToHex({ ...lch, l });
    if ((contrastRatio(best, backdrop) ?? 0) >= minimum) return best;
  }

  return best;
}

/**
 * Bends a semantic colour toward an accent along the shortest hue arc.
 *
 * A success green next to a blue accent reads as a clash, but recolouring it
 * to the accent throws away the meaning — "done" and "running" become one
 * colour. Rotating it part of the way keeps the semantics and settles the
 * palette: at strength 0 nothing moves, at 1 it lands on the accent hue.
 */
export function harmonize(color: string, accent: string, strength: number): string {
  const base = hexToOklch(color);
  const target = hexToOklch(accent);
  if (base === null || target === null) return color;

  const h = (base.h + hueDelta(base.h, target.h) * Math.min(1, Math.max(0, strength)) + 360) % 360;
  return oklchToHex({ ...base, c: Math.min(Math.max(base.c, target.c * 0.85), maxChroma(base.l, h)), h });
}
