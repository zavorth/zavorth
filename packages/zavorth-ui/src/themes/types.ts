import type { MessageKey } from '../i18n/catalog';

/**
 * The theme model.
 *
 * A theme has two independent axes, and keeping them independent is what
 * makes a palette usable:
 *
 *   - the MODE decides brightness: light, dark, or follow the operating
 *     system. It is the same axis as the operating system's own setting, so
 *     "system" is not a theme — it is the absence of a choice.
 *   - the SKIN decides identity: which colours the product wears. A skin
 *     paints in both modes, because a palette that only exists in the dark is
 *     a palette the operator cannot read at noon.
 *
 * The two multiply: Nord in light is a cold daylight blue-grey, Nord in dark
 * is the same hue at midnight. Choosing a skin never takes brightness away
 * from the operator, and choosing brightness never costs them their skin.
 */

/** The brightness the operator picked. `system` follows the operating system. */
export type ThemeMode = 'light' | 'dark' | 'system';

/** The brightness actually on screen after `system` is resolved. */
export type ResolvedThemeMode = 'light' | 'dark';

/**
 * A palette in its raw form.
 *
 * These are the colours an author chose, not the colours a component reads.
 * The derivation turns them into the roles the alias tier names; nothing
 * downstream ever reads a seed.
 */
export interface ThemeSeed {
  /** The page background. */
  readonly canvas: string;
  /** The primary text colour. */
  readonly foreground: string;
  /** The raised surface — cards. */
  readonly raised: string;
  /** The sunken surface — wells and inputs. */
  readonly sunken: string;
  /** The overlay surface — popovers and menus. */
  readonly overlay: string;
  /** The quiet text colour. */
  readonly mutedForeground: string;
  /** The brand colour, as a solid fill. */
  readonly accent: string;
  /**
   * The brand colour as a stroke: focus rings, selected text, the line that
   * says "this is the product speaking".
   *
   * It is often a different value from the fill. A pale brand fill and a
   * saturated brand stroke are the same identity seen at two intensities,
   * and forcing them into one value is what makes a theme look washed.
   */
  readonly stroke: string;
  /** The soft, brand-tinted surface — selected rows and badges. */
  readonly wash: string;
  /** The border colour. */
  readonly border: string;
  /** The destructive colour. */
  readonly danger: string;
}

/**
 * One skin: an identity that paints in both modes.
 *
 * A skin that only authored one mode gets the other synthesised, so the
 * operator is never offered a palette they cannot read.
 *
 * The name and the description are catalogue keys, not strings: a skin is
 * user-facing copy, and copy that lives in the code stops being copy the
 * moment the product speaks another language.
 */
export interface ThemeSkin {
  /** Stable identifier, used in storage and in the document attribute. */
  readonly id: string;
  /** Catalogue key for the display name. */
  readonly labelKey: MessageKey;
  /** Catalogue key for the one-line description. */
  readonly descriptionKey: MessageKey;
  /** The palette in light mode. */
  readonly light: ThemeSeed;
  /** The palette in dark mode. */
  readonly dark: ThemeSeed;
}

/**
 * A skin as it was authored.
 *
 * The light palette is optional: a skin that only painted the night says so
 * with `null`, and the registry lifts it toward paper when it loads.
 */
export interface ThemeSkinDefinition {
  /** Stable identifier, used in storage and in the document attribute. */
  readonly id: string;
  /** Catalogue key for the display name. */
  readonly labelKey: MessageKey;
  /** Catalogue key for the one-line description. */
  readonly descriptionKey: MessageKey;
  /** The palette in light mode, or `null` when it has to be synthesised. */
  readonly light: ThemeSeed | null;
  /** The palette in dark mode. */
  readonly dark: ThemeSeed;
}

/**
 * Every role the skin tier fills.
 *
 * The list is the contract between the token stylesheet and the engine: a
 * role that is missing here would paint as an unresolved variable, so the
 * list and the stylesheet are checked against each other by a test.
 */
export const THEME_PALETTE_ROLES = [
  'surface-canvas',
  'surface-raised',
  'surface-overlay',
  'surface-sunken',
  'surface-code',
  'surface-hover',
  'surface-active',
  'surface-selected',
  'surface-artwork',
  'surface-inverse',
  'surface-inverse-hover',
  'text-primary',
  'text-secondary',
  'text-muted',
  'text-disabled',
  'text-inverse',
  'text-on-brand',
  'text-accent',
  'text-success',
  'text-warning',
  'text-danger',
  'text-info',
  'text-violet',
  'border-subtle',
  'border-default',
  'border-strong',
  'border-accent',
  'border-success',
  'border-warning',
  'border-danger',
  'border-info',
  'border-violet',
  'accent-solid',
  'accent-hover',
  'accent-soft',
  'accent-contrast',
  'success-solid',
  'success-soft',
  'success-contrast',
  'success-bright',
  'success-deep',
  'warning-solid',
  'warning-soft',
  'warning-contrast',
  'danger-solid',
  'danger-hover',
  'danger-soft',
  'danger-contrast',
  'info-solid',
  'info-soft',
  'info-contrast',
  'violet-solid',
  'violet-hover',
  'violet-soft',
  'violet-contrast',
  'series-1',
  'series-2',
  'series-3',
  'series-4',
  'series-5',
  'series-6',
  'scrollbar-thumb',
  'scrollbar-thumb-hover',
  'focus-ring',
  'focus-offset',
  'scrim',
  'shadow-sm',
  'shadow-md',
  'shadow-lg',
  'shadow-xl',
  'glow-accent',
  'glow-accent-strong',
  'glow-info',
  'glow-success',
  'glow-success-strong',
  'glow-warning',
  'glow-violet',
  'glow-danger',
  'heat-1',
  'heat-2',
  'heat-3',
  'heat-4',
  'selection-background',
] as const;

/** A role the skin tier fills. */
export type ThemePaletteRole = (typeof THEME_PALETTE_ROLES)[number];

/** A palette, already resolved into every role. */
export type ThemePalette = Readonly<Record<ThemePaletteRole, string>>;

/** The attribute the host sets on the document root to name the skin. */
export const ZAVORTH_SKIN_ATTRIBUTE = 'data-zv-skin';

/** The attribute the host sets on the document root to name the resolved mode. */
export const ZAVORTH_MODE_ATTRIBUTE = 'data-zv-mode';

/** The skin used when nothing is chosen or the chosen skin is unknown. */
export const DEFAULT_SKIN_ID = 'zavorth';
