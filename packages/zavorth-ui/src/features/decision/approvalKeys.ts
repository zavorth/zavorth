/**
 * Keyboard decision for a plain pending approval card (no custom
 * questions): Enter approves, Esc rejects — the legacy approval keys.
 *
 * Guards mirror the legacy handler: modified keys, key-repeat holds and
 * IME composition never decide; non-empty editable targets keep their
 * keys; buttons keep native activation (Enter on a focused button
 * clicks that button, it must not also approve).
 */

export type ApprovalKeyAction = 'approve' | 'reject';

export interface ApprovalKeyEventLike {
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly repeat?: boolean;
  readonly isComposing?: boolean;
  /** Focus is inside an input/textarea/select (its keys win). */
  readonly targetIsEditable?: boolean;
  /** Focus is on a button (native activation wins). */
  readonly targetIsButton?: boolean;
}

/** The approval action for a key event, or null when the card must not decide. */
export function approvalKeyAction(event: ApprovalKeyEventLike): ApprovalKeyAction | null {
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || event.isComposing) {
    return null;
  }

  if (event.targetIsEditable || event.targetIsButton) {
    return null;
  }

  if (event.key === 'Enter') {
    return 'approve';
  }

  if (event.key === 'Escape') {
    return 'reject';
  }

  return null;
}
