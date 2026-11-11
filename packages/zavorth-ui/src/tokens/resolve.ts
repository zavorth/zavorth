/**
 * Reads a design token as a concrete colour.
 *
 * `getComputedStyle(element).getPropertyValue('--token')` returns the
 * declared token stream, not a colour: a token that holds `light-dark()` stays
 * unresolved until it is used in a real property. Sampling a real property
 * through a probe element forces the browser to resolve it, which is what a
 * canvas, an SVG fill or a terminal emulator needs.
 */

export type TokenColorProperty = 'color' | 'backgroundColor' | 'borderTopColor';

/**
 * CSS property each token colour property is sampled through.
 *
 * The CSSOM only accepts the dashed spelling: `setProperty('backgroundColor')`
 * is silently ignored and `getPropertyValue('backgroundColor')` always reads
 * an empty string.
 */
const CSS_PROPERTY_BY_TOKEN_PROPERTY: Record<TokenColorProperty, string> = {
  color: 'color',
  backgroundColor: 'background-color',
  borderTopColor: 'border-top-color',
};

const PROBE_ID = 'zv-token-probe';

const resolvedColors = new Map<string, string>();

function getProbe(): HTMLElement | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  if (document.body === null) return null;

  const existing = document.getElementById(PROBE_ID);
  if (existing instanceof HTMLElement) return existing;

  const probe = document.createElement('span');
  probe.id = PROBE_ID;
  probe.setAttribute('aria-hidden', 'true');
  probe.style.position = 'fixed';
  probe.style.top = '0';
  probe.style.left = '0';
  probe.style.width = '0';
  probe.style.height = '0';
  probe.style.overflow = 'hidden';
  probe.style.pointerEvents = 'none';
  document.body.appendChild(probe);
  return probe;
}

/**
 * Resolves a design token to the colour the current theme produces.
 *
 * The value is cached because the resolution forces a style recalculation.
 * Call {@link clearResolvedTokenColors} after a theme change.
 */
export function resolveTokenColor(
  token: string,
  property: TokenColorProperty = 'color',
): string {
  const cacheKey = `${property}|${token}`;
  const cached = resolvedColors.get(cacheKey);
  if (cached !== undefined) return cached;

  const probe = getProbe();
  if (probe === null) return '';

  const cssProperty = CSS_PROPERTY_BY_TOKEN_PROPERTY[property];
  probe.style.setProperty(cssProperty, `var(${token})`);
  const value = window.getComputedStyle(probe).getPropertyValue(cssProperty).trim();
  resolvedColors.set(cacheKey, value);
  return value;
}

/** Forgets every resolved colour, so the next read follows the new theme. */
export function clearResolvedTokenColors(): void {
  resolvedColors.clear();
}

/**
 * Converts a resolved colour into the `#rrggbb` form.
 *
 * Canvas and native window chrome want a hex string, not a CSS colour
 * function, so the same resolver has to speak both.
 */
export function toHexColor(color: string): string {
  const match = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(color);
  if (match === null) return color;

  const [, red, green, blue] = match;
  if (red === undefined || green === undefined || blue === undefined) return color;

  const channel = (value: string): string =>
    Math.round(Number.parseFloat(value)).toString(16).padStart(2, '0');

  return `#${channel(red)}${channel(green)}${channel(blue)}`;
}
