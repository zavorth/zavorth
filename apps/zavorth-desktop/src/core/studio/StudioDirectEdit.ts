export interface StudioDirectEditPayload {
  readonly elementId: string | null;
  readonly selector: string | null;
  readonly previousText: string;
  readonly newText: string;
}

export type StudioDirectEditResult =
  | { readonly ok: true; readonly html: string }
  | { readonly ok: false; readonly reason: 'target-missing' | 'target-stale' };

/**
 * Applies one inline text edit to the saved document.
 *
 * The target is the element the preview frame identified by `data-zv-id` or by
 * its generated selector. The saved document must still carry the text the
 * operator saw; otherwise the edit is refused instead of changing another
 * element that happens to contain the same words.
 */
export function applyStudioDirectEdit(
  html: string,
  payload: StudioDirectEditPayload,
): StudioDirectEditResult {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const target = findTarget(parsed, payload);
  if (!target) {
    return { ok: false, reason: 'target-missing' };
  }
  if ((target.textContent ?? '').trim() !== payload.previousText) {
    return { ok: false, reason: 'target-stale' };
  }

  target.textContent = payload.newText;
  const doctype = html.match(/^\s*<!doctype[^>]*>/i)?.[0] ?? '<!doctype html>';
  return { ok: true, html: `${doctype}\n${parsed.documentElement.outerHTML}` };
}

function findTarget(
  document: Document,
  payload: StudioDirectEditPayload,
): Element | null {
  if (payload.elementId) {
    const byId = Array.from(document.querySelectorAll('[data-zv-id]'))
      .find((element) => element.getAttribute('data-zv-id') === payload.elementId);
    if (byId) return byId;
  }
  if (!payload.selector) return null;
  try {
    return document.querySelector(payload.selector);
  } catch {
    return null;
  }
}
