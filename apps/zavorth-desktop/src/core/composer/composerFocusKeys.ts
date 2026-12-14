/**
 * Type-to-focus gate.
 *
 * Typing a printable character while nothing editable owns the focus
 * should land in the composer (and the character is inserted), the way
 * a chat client behaves. Every richer target keeps its keys: editable
 * fields, IME composition, modified shortcuts, and modal dialogs block.
 */

export interface TypeToFocusEventLike {
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly isComposing?: boolean;
  readonly keyCode?: number;
  readonly target?: EventTarget | null;
}

export interface TypeToFocusDocumentLike {
  readonly activeElement?: Element | null;
  querySelector: (selector: string) => Element | null;
}

const EDITABLE_SELECTOR = 'input, textarea, select, [contenteditable="true"]';
const BLOCKING_OVERLAY_SELECTOR = '[role="dialog"]';

function targetIsEditable(event: TypeToFocusEventLike, doc: TypeToFocusDocumentLike): boolean {
  const target = event.target instanceof Element ? event.target : null;
  const active = doc.activeElement instanceof Element ? doc.activeElement : null;
  const candidate = target ?? active;

  return candidate ? candidate.closest(EDITABLE_SELECTOR) !== null : false;
}

/**
 * True when a keydown should be redirected into the composer: a single
 * printable character, no modifiers, not composing, focus is not in an
 * editable field, and no modal dialog is up.
 */
export function shouldTypeToFocus(event: TypeToFocusEventLike, doc: TypeToFocusDocumentLike): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return false;
  }

  if (event.isComposing || event.keyCode === 229) {
    return false;
  }

  if (!event.key || event.key.length !== 1) {
    return false;
  }

  if (targetIsEditable(event, doc)) {
    return false;
  }

  if (doc.querySelector(BLOCKING_OVERLAY_SELECTOR)) {
    return false;
  }

  return true;
}
