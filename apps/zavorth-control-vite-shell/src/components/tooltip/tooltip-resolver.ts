/**
 * Tooltip resolution for the control shell (OpenClaw tooltip-title pattern).
 *
 * Pure resolver: given an element, returns the tooltip text following the
 * attribute precedence `data-tooltip` -> `title` -> `aria-label`. The text
 * flows through the shared locale service so translations keep working, and
 * `title` is suppressed on hover-capable pointers because the styled tooltip
 * replaces it (native double-tooltips read as broken chrome).
 */

export type TooltipAttribute = 'data-tooltip' | 'title' | 'aria-label';

export function readTooltipAttribute(element: Element): TooltipAttribute | null {
  if (element.hasAttribute('data-tooltip')) return 'data-tooltip';
  if (element.hasAttribute('title')) return 'title';
  if (element.hasAttribute('aria-label')) return 'aria-label';
  return null;
}

export function resolveTooltipText(element: Element, translate: (value: string) => string): string {
  const attribute = readTooltipAttribute(element);
  if (!attribute) return '';
  const raw = element.getAttribute(attribute);
  if (!raw) return '';
  return translate(raw);
}

/** Suppresses the native title bubble on devices that render the styled tooltip. */
export function hasNativeTitleHover(element: Element): boolean {
  return typeof window !== 'undefined'
    && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches === true
    && element.hasAttribute('title');
}
