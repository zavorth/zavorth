import {
  ensureContrastOklch,
  harmonize,
  mixOklab,
  readableOn,
  shade,
  withAlpha,
} from './color';
import type { ResolvedThemeMode, ThemePalette, ThemeSeed } from './types';

/**
 * From a raw palette to the roles the product reads.
 *
 * A seed is a handful of colours an author chose. The roles are what a
 * component asks for — and there are far more of them than a seed has
 * colours, so most of the work here is derivation: what is the hover veil of
 * this canvas, what ink reads on this brand, what does the shadow of this
 * surface look like.
 *
 * Two rules keep the result honest:
 *
 *   - Every derivation is measured, not guessed. A contrast floor decides
 *     when a colour has to move; a measurement decides which ink reads.
 *   - A colour is never derived from a hue it does not have. The status
 *     families bend toward the brand a fraction of the way, which settles the
 *     palette without throwing away what "done" and "running" mean.
 */

/** The ink a saturated surface carries in light mode. */
const BRAND_INK = '#ffffff';

/** The ink a saturated surface carries in dark mode. */
const BRAND_INK_DARK = '#12161e';

/** The near-black the design system paints with. */
const DEEP_INK = '#12161e';

/** The near-white the design system paints with. */
const PAPER_INK = '#eff2f7';

/**
 * The paper agent artwork is drawn on.
 *
 * An agent's colour can be as dark as onyx, so a face needs a light ground in
 * both modes. The value is constant on purpose: artwork does not change when
 * the operator switches themes.
 */
const ARTWORK_PAPER = '#eff2f7';

/** The status families, before they are bent toward the brand. */
const SUCCESS_SEED = '#3eac6c';
const WARNING_SEED = '#d59533';
const INFO_SEED = '#389ab5';
const VIOLET_SEED = '#8460d2';

/** How far a status colour bends toward the brand colour. */
const HARMONIZE_STRENGTH = 0.22;

/**
 * Builds a light palette from a dark one.
 *
 * A skin that only authored the dark end of the spectrum still has to be
 * readable at noon. Rather than refuse the combination, the dark palette is
 * lifted toward paper: the brand keeps its hue, the neutrals become a tinted
 * white, and the text becomes a tinted near-black.
 */
export function synthesizeLightSeed(dark: ThemeSeed): ThemeSeed {
  const brand = dark.stroke;

  return {
    canvas: mixOklab('#ffffff', brand, 0.04),
    foreground: mixOklab('#161616', brand, 0.12),
    raised: '#ffffff',
    sunken: mixOklab('#f2f4f8', brand, 0.1),
    overlay: '#ffffff',
    mutedForeground: mixOklab('#6b6b70', brand, 0.22),
    accent: brand,
    stroke: brand,
    wash: mixOklab('#ffffff', brand, 0.12),
    border: mixOklab('#dfe3ea', brand, 0.2),
    danger: mixOklab('#b94a3a', brand, 0.08),
  };
}

/**
 * Resolves a seed into every role the alias tier names.
 *
 * The mode decides which way each derivation leans: a veil darkens on a light
 * canvas and lightens on a dark one, an ink flips with the surface it sits on,
 * and a solid deepens or brightens until the ink beside it reads.
 */
export function deriveThemePalette(seed: ThemeSeed, mode: ResolvedThemeMode): ThemePalette {
  const isDark = mode === 'dark';

  const canvas = seed.canvas;
  const foreground = seed.foreground;
  const mutedForeground = seed.mutedForeground;

  /*
   * The veil that sits over whatever is underneath. It takes the text
   * colour, because in both modes the text is the ink that contrasts with
   * the page — a dark veil on a light canvas, a light veil on a dark one.
   */
  const veilInk = foreground;

  /*
   * A border is a quieter text. Taking the ink from the quiet text colour
   * keeps borders and labels in the same family, which is what stops a
   * palette from reading as two colour schemes stacked on each other.
   */
  const borderInk = mutedForeground;

  /* Surfaces */
  const surfaceRaised = seed.raised;
  const surfaceOverlay = seed.overlay;
  const surfaceSunken = seed.sunken;
  const surfaceCode = mixOklab(seed.sunken, canvas, 0.45);
  const surfaceSelected = seed.wash;
  const surfaceInverse = isDark
    ? mixOklab(foreground, PAPER_INK, 0.88)
    : mixOklab(foreground, DEEP_INK, 0.88);
  const surfaceInverseHover = isDark
    ? mixOklab(foreground, PAPER_INK, 0.72)
    : mixOklab(foreground, DEEP_INK, 0.72);

  /* Text */
  /*
   * The text colours carry contrast floors, and they carry them for a
   * reason: a skin is authored by eye, and an author's foreground is not
   * obliged to clear 4.5:1 on the author's own canvas. The floors are
   * measured, not guessed, so a palette that already reads is left alone
   * and a palette that does not is moved by the smallest amount that fixes
   * it.
   *
   *   - primary is body copy: 4.5:1.
   *   - secondary is still body copy — captions, card descriptions: 4.5:1.
   *   - muted is for hints and labels that carry no meaning on their own:
   *     3:1, which is the WCAG floor for large text and for UI boundaries.
   *   - disabled is exempt: it is meant to look inactive.
   */
  const textPrimary = ensureContrastOklch(seed.foreground, canvas, 4.5);
  const textSecondary = ensureContrastOklch(mixOklab(textPrimary, mutedForeground, 0.5), canvas, 4.5);
  const textMuted = ensureContrastOklch(seed.mutedForeground, canvas, 3);
  const textDisabled = mixOklab(textMuted, canvas, 0.45);
  const textInverse = isDark
    ? mixOklab(textPrimary, DEEP_INK, 0.88)
    : mixOklab(textPrimary, PAPER_INK, 0.88);

  /*
   * The brand fill and the brand stroke are two intensities of one identity.
   * The fill is deepened until the ink beside it reads; the stroke keeps the
   * author's saturation, because a stroke is seen as a line and a line
   * washed toward the page disappears.
   */
  const brandInk = isDark ? BRAND_INK_DARK : BRAND_INK;
  const accentSolid = ensureContrastOklch(seed.accent, brandInk, 4.5);
  const accentHover = isDark ? shade(accentSolid, 0.16) : shade(accentSolid, -0.16);
  const accentContrast = brandInk;

  /* Status families — bent toward the brand, never replaced by it. */
  const successSeed = harmonize(SUCCESS_SEED, seed.stroke, HARMONIZE_STRENGTH);
  const warningSeed = harmonize(WARNING_SEED, seed.stroke, HARMONIZE_STRENGTH);
  const infoSeed = harmonize(INFO_SEED, seed.stroke, HARMONIZE_STRENGTH);
  const violetSeed = harmonize(VIOLET_SEED, seed.stroke, HARMONIZE_STRENGTH);

  const successSolid = ensureContrastOklch(successSeed, brandInk, 4.5);
  const warningSolid = ensureContrastOklch(warningSeed, brandInk, 4.5);
  const infoSolid = ensureContrastOklch(infoSeed, brandInk, 4.5);
  const violetSolid = ensureContrastOklch(violetSeed, brandInk, 4.5);
  const dangerSolid = ensureContrastOklch(seed.danger, brandInk, 4.5);

  /* Borders */
  const borderSubtle = withAlpha(borderInk, isDark ? 0.1 : 0.12);
  const borderDefault = withAlpha(borderInk, isDark ? 0.18 : 0.2);
  const borderStrong = withAlpha(borderInk, isDark ? 0.3 : 0.34);

  /* Elevation */
  const shadowInk = isDark ? '#000000' : mixOklab(foreground, '#000000', 0.35);
  const shadowSm = `0 1px 2px ${withAlpha(shadowInk, isDark ? 0.35 : 0.08)}`;
  const shadowMd = `0 4px 12px ${withAlpha(shadowInk, isDark ? 0.45 : 0.12)}`;
  const shadowLg = `0 6px 20px ${withAlpha(shadowInk, isDark ? 0.55 : 0.16)}`;
  const shadowXl = `0 12px 32px ${withAlpha(shadowInk, isDark ? 0.6 : 0.2)}`;

  /* Scrim */
  const scrim = isDark
    ? withAlpha('#000000', 0.4)
    : withAlpha(mixOklab(foreground, '#000000', 0.7), 0.32);

  return {
    'surface-canvas': canvas,
    'surface-raised': surfaceRaised,
    'surface-overlay': surfaceOverlay,
    'surface-sunken': surfaceSunken,
    'surface-code': surfaceCode,
    'surface-hover': withAlpha(veilInk, isDark ? 0.06 : 0.05),
    'surface-active': withAlpha(veilInk, isDark ? 0.11 : 0.09),
    'surface-selected': surfaceSelected,
    'surface-artwork': ARTWORK_PAPER,
    'surface-inverse': surfaceInverse,
    'surface-inverse-hover': surfaceInverseHover,

    'text-primary': textPrimary,
    'text-secondary': textSecondary,
    'text-muted': textMuted,
    'text-disabled': textDisabled,
    'text-inverse': textInverse,
    'text-on-brand': readableOn(accentSolid, [BRAND_INK, BRAND_INK_DARK]),
    'text-accent': ensureContrastOklch(seed.stroke, canvas, 4.5),
    'text-success': ensureContrastOklch(successSeed, canvas, 4.5),
    'text-warning': ensureContrastOklch(warningSeed, canvas, 4.5),
    'text-danger': ensureContrastOklch(seed.danger, canvas, 4.5),
    'text-info': ensureContrastOklch(infoSeed, canvas, 4.5),
    'text-violet': ensureContrastOklch(violetSeed, canvas, 4.5),

    'border-subtle': borderSubtle,
    'border-default': borderDefault,
    'border-strong': borderStrong,
    'border-accent': withAlpha(seed.stroke, isDark ? 0.38 : 0.42),
    'border-success': withAlpha(successSolid, isDark ? 0.38 : 0.42),
    'border-warning': withAlpha(warningSolid, isDark ? 0.38 : 0.42),
    'border-danger': withAlpha(dangerSolid, isDark ? 0.38 : 0.42),
    'border-info': withAlpha(infoSolid, isDark ? 0.38 : 0.42),
    'border-violet': withAlpha(violetSolid, isDark ? 0.38 : 0.42),

    'accent-solid': accentSolid,
    'accent-hover': accentHover,
    'accent-soft': withAlpha(seed.stroke, isDark ? 0.14 : 0.1),
    'accent-contrast': accentContrast,

    'success-solid': successSolid,
    'success-soft': withAlpha(successSolid, isDark ? 0.14 : 0.12),
    'success-contrast': brandInk,
    'success-bright': shade(successSeed, 0.35),
    'success-deep': shade(successSeed, -0.35),

    'warning-solid': warningSolid,
    'warning-soft': withAlpha(warningSolid, isDark ? 0.14 : 0.12),
    'warning-contrast': brandInk,

    'danger-solid': dangerSolid,
    'danger-hover': isDark ? shade(dangerSolid, 0.16) : shade(dangerSolid, -0.16),
    'danger-soft': withAlpha(dangerSolid, isDark ? 0.14 : 0.12),
    'danger-contrast': brandInk,

    'info-solid': infoSolid,
    'info-soft': withAlpha(infoSolid, isDark ? 0.14 : 0.12),
    'info-contrast': brandInk,

    'violet-solid': violetSolid,
    'violet-hover': isDark ? shade(violetSolid, 0.16) : shade(violetSolid, -0.16),
    'violet-soft': withAlpha(violetSolid, isDark ? 0.14 : 0.12),
    'violet-contrast': brandInk,

    'series-1': accentSolid,
    'series-2': successSolid,
    'series-3': violetSolid,
    'series-4': warningSolid,
    'series-5': infoSolid,
    'series-6': dangerSolid,

    'scrollbar-thumb': withAlpha(borderInk, isDark ? 0.22 : 0.28),
    'scrollbar-thumb-hover': withAlpha(borderInk, isDark ? 0.36 : 0.45),

    'focus-ring': withAlpha(seed.stroke, 0.55),
    'focus-offset': isDark
      ? mixOklab(surfaceRaised, DEEP_INK, 0.6)
      : mixOklab(surfaceRaised, '#ffffff', 0.6),

    scrim,
    'shadow-sm': shadowSm,
    'shadow-md': shadowMd,
    'shadow-lg': shadowLg,
    'shadow-xl': shadowXl,

    'glow-accent': withAlpha(seed.stroke, 0.3),
    'glow-accent-strong': withAlpha(seed.stroke, 0.35),
    'glow-info': withAlpha(infoSolid, 0.3),
    'glow-success': withAlpha(successSolid, 0.22),
    'glow-success-strong': withAlpha(successSolid, 0.4),
    'glow-warning': withAlpha(warningSolid, 0.35),
    'glow-violet': withAlpha(violetSolid, 0.4),
    'glow-danger': withAlpha(dangerSolid, 0.45),

    'heat-1': infoSolid,
    'heat-2': accentSolid,
    'heat-3': violetSolid,
    'heat-4': dangerSolid,

    'selection-background': withAlpha(seed.stroke, 0.35),
  };
}
