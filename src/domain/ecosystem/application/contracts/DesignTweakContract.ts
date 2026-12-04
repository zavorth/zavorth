/**
 * Design tweaks — the token panel, deterministic end to end.
 *
 * A tweak is a token the operator adjusts directly: drag a slider, the value
 * changes, the surface re-renders. No model sits in this loop — every movement
 * is a validated token patch, resolved and serialized by the token layer, in
 * the same instant the operator sees it.
 *
 * The panel also carries the live contrast check: WCAG AA, computed from the
 * two token values on every movement. Dragging a color that breaks the
 * contrast against its background is named immediately — the operator reads
 * the consequence while the hand is still on the slider, which is the whole
 * point of judging as you work instead of judging afterwards.
 *
 * This module is dependency-free and deterministic, the same discipline as
 * the token layer and the direct-edit engine.
 */

import { CONTRACTS } from '../../../../contracts/registry.js';
import {
  ZAVORTH_DESIGN_TOKEN_CONTRACT_VERSION,
  applyDesignTokenPatch,
  resolveDesignTokenSet,
  serializeDesignTokensAsCss,
  type DesignTokenResolution,
  type DesignTokenSet,
  type DesignTypographyValue,
  type ResolvedDesignToken,
} from './DesignTokenContract.js';

export const ZAVORTH_DESIGN_TWEAK_CONTRACT_VERSION = CONTRACTS.ZAVORTH_DESIGN_TWEAK;

/** The resolved side of a token resolution: the only side a panel consumes. */
export type ResolvedDesignTokens = Extract<DesignTokenResolution, { ok: true }>;

/** What the panel renders for one token. */
export type DesignTweak = {
  name: string;
  kind: ResolvedDesignToken['kind'];
  value: string | DesignTypographyValue;
  /** Deterministic bounds for a numeric slider: what the panel offers. */
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
};

const LENGTH_PATTERN = /^([\d.]+)(px|rem|em|%)$/;

const UNIT_BOUNDS: Record<string, { max: number; step: number }> = {
  px: { max: 128, step: 1 },
  rem: { max: 8, step: 0.125 },
  em: { max: 8, step: 0.125 },
  '%': { max: 100, step: 1 },
};

/**
 * Builds the tweaks of a resolved token set.
 *
 * Color, spacing, radius, shadow, typography and raw are all offered; only
 * the pure lengths get numeric bounds, derived from the unit, so a slider
 * cannot offer nonsense. The bounds are the panel's offering — the patch
 * contract still validates every value the operator lands on.
 */
export function buildDesignTweaks(resolution: ResolvedDesignTokens): DesignTweak[] {
  return resolution.tokens.map((token) => {
    if (token.kind !== 'spacing' && token.kind !== 'radius') {
      return { name: token.name, kind: token.kind, value: token.value };
    }
    const value = String(token.value);
    const match = LENGTH_PATTERN.exec(value);
    if (!match) {
      return { name: token.name, kind: token.kind, value };
    }
    const amount = Number(match[1]);
    const unit = match[2] ?? 'px';
    const bounds = UNIT_BOUNDS[unit] ?? { max: 128, step: 1 };
    if (!Number.isFinite(amount)) {
      return { name: token.name, kind: token.kind, value };
    }
    return {
      name: token.name,
      kind: token.kind,
      value,
      unit,
      min: 0,
      max: bounds.max,
      step: bounds.step,
    };
  });
}

export type DesignTweakResult =
  | { ok: true; set: DesignTokenSet; css: string }
  | { ok: false; issues: string[] };

function resolveDesignTokenKind(set: DesignTokenSet, name: string): ResolvedDesignToken['kind'] {
  const resolution = resolveDesignTokenSet(set);
  if (!resolution.ok) {
    return 'raw';
  }
  return resolution.tokens.find((token) => token.name === name)?.kind ?? 'raw';
}

/**
 * Applies one tweak: a token value, patched, resolved and serialized.
 *
 * This is what a slider movement calls — no model, no latency budget, no
 * failure mode beyond the contract's own: the value either holds it or the
 * offending token is named.
 */
export function applyDesignTweak(
  set: DesignTokenSet,
  input: { name: string; value: string | DesignTypographyValue },
): DesignTweakResult {
  const existing = set.tokens[input.name];
  if (!existing) {
    return {
      ok: false,
      issues: [
        `The token "${input.name}" does not exist in this set: a tweak adjusts what exists, and authoring a new token is not a tweak.`,
      ],
    };
  }
  const kind = existing.kind === 'ref'
    ? resolveDesignTokenKind(set, input.name)
    : existing.kind;
  const tokenValue = kind === 'typography'
    ? { kind: 'typography' as const, value: input.value as DesignTypographyValue }
    : { kind: kind as 'color' | 'spacing' | 'radius' | 'shadow' | 'raw', value: String(input.value) };

  const patch = applyDesignTokenPatch(set, { [input.name]: tokenValue });
  if (!patch.ok) {
    return { ok: false, issues: (patch as { ok: false; issues: string[] }).issues };
  }
  const resolution = resolveDesignTokenSet(patch.set);
  if (!resolution.ok) {
    return { ok: false, issues: (resolution as { ok: false; issues: string[] }).issues };
  }
  return { ok: true, set: patch.set, css: serializeDesignTokensAsCss(resolution.tokens) };
}

const HEX_SHORT_PATTERN = /^#([0-9a-f])([0-9a-f])([0-9a-f])([0-9a-f]?)$/i;
const HEX_LONG_PATTERN = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?$/i;
const RGB_PATTERN = /^rgba?\s*\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i;
const HSL_PATTERN = /^hsla?\s*\(\s*([\d.-]+)(?:deg)?\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%(?:\s*,\s*([\d.]+))?\s*\)$/i;

type Rgb = { r: number; g: number; b: number; a: number };

function hslToRgb(hue: number, saturation: number, lightness: number): Rgb {
  const sat = saturation / 100;
  const light = lightness / 100;
  const chroma = (1 - Math.abs(2 * light - 1)) * sat;
  const huePrime = (((hue % 360) + 360) % 360) / 60;
  const x = chroma * (1 - Math.abs((huePrime % 2) - 1));
  const [r1, g1, b1] = huePrime < 1
    ? [chroma, x, 0]
    : huePrime < 2
      ? [x, chroma, 0]
      : huePrime < 3
        ? [0, chroma, x]
        : huePrime < 4
          ? [0, x, chroma]
          : huePrime < 5
            ? [x, 0, chroma]
            : [chroma, 0, x];
  const shift = light - chroma / 2;
  return {
    r: Math.round((r1 + shift) * 255),
    g: Math.round((g1 + shift) * 255),
    b: Math.round((b1 + shift) * 255),
    a: 1,
  };
}

function parseColor(value: string): Rgb | null {
  const clean = value.trim().toLowerCase();
  if (clean === 'white' || clean === '#fff') {
    return { r: 255, g: 255, b: 255, a: 1 };
  }
  if (clean === 'black' || clean === '#000') {
    return { r: 0, g: 0, b: 0, a: 1 };
  }
  if (clean === 'transparent') {
    return { r: 255, g: 255, b: 255, a: 0 };
  }
  const short = HEX_SHORT_PATTERN.exec(clean);
  if (short) {
    return {
      r: Number.parseInt((short[1] ?? '') + (short[1] ?? ''), 16),
      g: Number.parseInt((short[2] ?? '') + (short[2] ?? ''), 16),
      b: Number.parseInt((short[3] ?? '') + (short[3] ?? ''), 16),
      a: short[4] ? Number.parseInt((short[4] ?? '') + (short[4] ?? ''), 16) / 255 : 1,
    };
  }
  const long = HEX_LONG_PATTERN.exec(clean);
  if (long) {
    return {
      r: Number.parseInt(long[1] ?? '0', 16),
      g: Number.parseInt(long[2] ?? '0', 16),
      b: Number.parseInt(long[3] ?? '0', 16),
      a: long[4] ? Number.parseInt(long[4], 16) / 255 : 1,
    };
  }
  const rgb = RGB_PATTERN.exec(clean);
  if (rgb) {
    return {
      r: Number(rgb[1]),
      g: Number(rgb[2]),
      b: Number(rgb[3]),
      a: rgb[4] !== undefined ? Number(rgb[4]) : 1,
    };
  }
  const hsl = HSL_PATTERN.exec(clean);
  if (hsl) {
    const converted = hslToRgb(Number(hsl[1]), Number(hsl[2]), Number(hsl[3]));
    return { ...converted, a: hsl[4] !== undefined ? Number(hsl[4]) : 1 };
  }
  return null;
}

function channelLuminance(channel: number): number {
  const normalized = Math.max(0, Math.min(255, channel)) / 255;
  return normalized <= 0.04045
    ? normalized / 12.92
    : Math.pow((normalized + 0.055) / 1.055, 2.4);
}

function luminanceOf(color: Rgb): number {
  return 0.2126 * channelLuminance(color.r)
    + 0.7152 * channelLuminance(color.g)
    + 0.0722 * channelLuminance(color.b);
}

/**
 * The WCAG contrast ratio of two colors.
 *
 * Pure math: the ratio a lighthouse reads, from 1 (invisible) to 21 (black on
 * white). A translucent foreground is composed over its background, the way
 * the rendered surface actually looks. Colors the parser does not know yield
 * `null` — unknown is never reported as passing.
 */
export function computeContrastRatio(foreground: string, background: string): number | null {
  const front = parseColor(foreground);
  const back = parseColor(background);
  if (!front || !back) {
    return null;
  }
  const composed = front.a < 1
    ? {
        r: Math.round(front.r * front.a + back.r * (1 - front.a)),
        g: Math.round(front.g * front.a + back.g * (1 - front.a)),
        b: Math.round(front.b * front.a + back.b * (1 - front.a)),
      }
    : front;
  const frontLuminance = luminanceOf({ ...composed, a: 1 });
  const backLuminance = luminanceOf(back);
  const lighter = Math.max(frontLuminance, backLuminance);
  const darker = Math.min(frontLuminance, backLuminance);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

/** The WCAG AA thresholds the live check judges against. */
export const CONTRAST_NORMAL_TEXT_MINIMUM = 4.5;
export const CONTRAST_LARGE_TEXT_MINIMUM = 3.0;

export type DesignContrastCheck = {
  foreground: string;
  background: string;
  /** The ratio, or null when either color is not one the parser knows. */
  ratio: number | null;
  passesNormalText: boolean | null;
  passesLargeText: boolean | null;
};

/**
 * The live contrast check of the panel: one pair, judged on the spot.
 *
 * The thresholds are WCAG AA. A ratio that cannot be computed keeps the
 * verdicts `null` — the panel says "not assessable", never "fine".
 */
export function auditDesignContrast(input: { foreground: string; background: string }): DesignContrastCheck {
  const ratio = computeContrastRatio(input.foreground, input.background);
  return {
    foreground: input.foreground,
    background: input.background,
    ratio,
    passesNormalText: ratio === null ? null : ratio >= CONTRAST_NORMAL_TEXT_MINIMUM,
    passesLargeText: ratio === null ? null : ratio >= CONTRAST_LARGE_TEXT_MINIMUM,
  };
}

/**
 * Judges a pair of tokens by name, from a resolved set.
 *
 * Missing tokens or non-color values yield `null` — the panel shows the pair
 * as not assessable instead of guessing what the author meant.
 */
export function auditTokenContrast(
  resolution: ResolvedDesignTokens,
  pair: { foreground: string; background: string },
): DesignContrastCheck | null {
  const foreground = resolution.tokens.find((token) => token.name === pair.foreground);
  const background = resolution.tokens.find((token) => token.name === pair.background);
  if (!foreground || !background || foreground.kind !== 'color' || background.kind !== 'color') {
    return null;
  }
  return auditDesignContrast({
    foreground: String(foreground.value),
    background: String(background.value),
  });
}

export { ZAVORTH_DESIGN_TOKEN_CONTRACT_VERSION };
