/**
 * Deterministic accessibility checks for the Studio canvas.
 *
 * These four rules are a small, explainable subset: a document language, image
 * alternative text, an accessible name for every control, and a heading order
 * that never skips a level. They are not a WCAG conformance test, and the
 * surface never presents them as one.
 */

export type StudioAccessibilityRule =
  | 'document-language'
  | 'image-alt'
  | 'control-name'
  | 'heading-order';

export interface StudioAccessibilityFinding {
  readonly rule: StudioAccessibilityRule;
  readonly target: string;
}

export interface StudioAccessibilityAuditResult {
  readonly findings: readonly StudioAccessibilityFinding[];
  readonly truncated: boolean;
}

const MAX_AUDITABLE_DOCUMENT_LENGTH = 2_000_000;
const MAX_REPORTED_FINDINGS = 200;

export class StudioAccessibilityAuditError extends Error {
  public constructor() {
    super('The HTML document is too large for the built-in accessibility checks.');
    this.name = 'StudioAccessibilityAuditError';
  }
}

export function auditStudioAccessibility(html: string): StudioAccessibilityAuditResult {
  if (html.length > MAX_AUDITABLE_DOCUMENT_LENGTH) {
    throw new StudioAccessibilityAuditError();
  }

  const document = new DOMParser().parseFromString(html, 'text/html');
  const findings: StudioAccessibilityFinding[] = [];

  addDocumentLanguageFinding(document, findings);
  addImageAlternativeFindings(document, findings);
  addControlNameFindings(document, findings);
  addHeadingOrderFindings(document, findings);

  return Object.freeze({
    findings: Object.freeze(findings.slice(0, MAX_REPORTED_FINDINGS)),
    truncated: findings.length > MAX_REPORTED_FINDINGS,
  });
}

function addDocumentLanguageFinding(
  document: Document,
  findings: StudioAccessibilityFinding[],
): void {
  if (!document.documentElement.getAttribute('lang')?.trim()) {
    findings.push({ rule: 'document-language', target: 'html' });
  }
}

function addImageAlternativeFindings(
  document: Document,
  findings: StudioAccessibilityFinding[],
): void {
  for (const image of document.querySelectorAll('img')) {
    if (!image.hasAttribute('alt')) {
      findings.push({ rule: 'image-alt', target: describeElement(image) });
    }
  }
}

function addControlNameFindings(
  document: Document,
  findings: StudioAccessibilityFinding[],
): void {
  const controls = document.querySelectorAll(
    'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"]',
  );

  for (const control of controls) {
    if (hasAccessibleName(control)) continue;
    findings.push({ rule: 'control-name', target: describeElement(control) });
  }
}

function addHeadingOrderFindings(
  document: Document,
  findings: StudioAccessibilityFinding[],
): void {
  let previousLevel = 0;

  for (const heading of document.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
    const currentLevel = Number(heading.tagName.slice(1));
    if (previousLevel > 0 && currentLevel > previousLevel + 1) {
      findings.push({ rule: 'heading-order', target: describeElement(heading) });
    }
    previousLevel = currentLevel;
  }
}

function hasAccessibleName(element: Element): boolean {
  if (hasNonEmptyAttribute(element, 'aria-label') || hasReferencedLabel(element)) return true;
  if (hasNonEmptyAttribute(element, 'title')) return true;
  if (element.matches('input[type="submit"], input[type="reset"], input[type="button"]')) {
    return hasNonEmptyAttribute(element, 'value');
  }
  if (element.matches('input[type="image"]')) return hasNonEmptyAttribute(element, 'alt');
  if (element.matches('input, select, textarea') && hasAssociatedLabel(element)) return true;
  return Boolean(element.textContent?.trim());
}

function hasReferencedLabel(element: Element): boolean {
  const ids = element.getAttribute('aria-labelledby')?.trim().split(/\s+/) ?? [];
  return ids.some((id) => Boolean(element.ownerDocument.getElementById(id)?.textContent?.trim()));
}

function hasAssociatedLabel(element: Element): boolean {
  if (element.closest('label')?.textContent?.trim()) return true;
  const id = element.getAttribute('id');
  return Boolean(
    id
      && [...element.ownerDocument.querySelectorAll('label[for]')].some(
        (label) => label.getAttribute('for') === id && label.textContent?.trim(),
      ),
  );
}

function hasNonEmptyAttribute(element: Element, name: string): boolean {
  return Boolean(element.getAttribute(name)?.trim());
}

function describeElement(element: Element): string {
  const identifier = element.getAttribute('id')?.trim().slice(0, 80);
  return identifier ? `${element.tagName.toLowerCase()}#${identifier}` : element.tagName.toLowerCase();
}
