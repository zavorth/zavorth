/**
 * The chip that follows the pointer while a file or text selection is dragged
 * over the composer.
 *
 * Native HTML5 drag does not expose pointer moves to the drop target, but it
 * keeps reporting `dragover` with client coordinates, so the chip is moved from
 * that event. The descriptor is resolved from the payload snapshot (type list
 * plus whatever text the browser allows during a drag), kept structural so the
 * decision is pure and testable away from a real `DataTransfer`.
 */

export const DRAG_GHOST_OFFSET_X_PX = 14;
export const DRAG_GHOST_OFFSET_Y_PX = 12;
export const DRAG_GHOST_TEXT_LIMIT = 48;

export type ComposerDragGhostDescriptor =
  | { readonly kind: 'files'; readonly fileCount: number }
  | { readonly kind: 'url'; readonly host: string }
  | { readonly kind: 'text'; readonly snippet: string };

/** The slice of `DataTransfer` this module reasons about. */
export interface ComposerDragPayload {
  readonly types: readonly string[];
  readonly items?: ArrayLike<{ readonly kind: string }>;
  readonly getData: (format: string) => string;
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/gu, ' ').trim();
}

function textSnippet(value: string): string | null {
  const collapsed = collapseWhitespace(value);
  if (!collapsed) return null;
  return collapsed.length > DRAG_GHOST_TEXT_LIMIT
    ? `${collapsed.slice(0, DRAG_GHOST_TEXT_LIMIT - 1)}…`
    : collapsed;
}

function hostOf(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl.trim());
    return url.hostname || null;
  } catch {
    return null;
  }
}

/**
 * Names what the drop will do, preferring the most specific payload: a file
 * drag reads as an attachment count, a web address reads as its host, and any
 * other text reads as a trimmed snippet. Unknown payloads yield null, which
 * keeps the composer highlight off as well.
 */
export function describeComposerDragGhost(
  payload: ComposerDragPayload,
): ComposerDragGhostDescriptor | null {
  if (payload.types.includes('Files')) {
    const items = payload.items ? Array.from(payload.items) : [];
    const fileCount = items.filter((item) => item.kind === 'file').length;
    return { kind: 'files', fileCount };
  }

  const uriList = payload.getData('text/uri-list');
  if (payload.types.includes('text/uri-list') && uriList) {
    const host = hostOf(uriList.split('\n')[0] ?? '');
    if (host) return { kind: 'url', host };
  }

  if (payload.types.includes('text/plain')) {
    const snippet = textSnippet(payload.getData('text/plain'));
    if (snippet) return { kind: 'text', snippet };
  }

  return null;
}

export interface ComposerDragGhost {
  /** Places the chip just below-right of the cursor. */
  moveTo(clientX: number, clientY: number): void;
  /** Removes the chip from the document; safe to call twice. */
  destroy(): void;
}

/**
 * Creates the floating chip in the body, outside the drag target subtree, so
 * re-renders and the drop highlight cannot clip it. It is decorative and never
 * accepts pointer events, so it cannot disturb the drop itself.
 */
export function createComposerDragGhost(label: string): ComposerDragGhost {
  const element = document.createElement('div');
  element.setAttribute('data-testid', 'composer-drag-ghost');
  element.setAttribute('aria-hidden', 'true');
  element.className =
    'fixed left-0 top-0 z-[9999] pointer-events-none max-w-[16rem] truncate rounded-xl ' +
    'border border-zv-line/80 bg-zv-surface/95 px-3 py-1.5 text-[11.5px] font-medium ' +
    'text-zv-primary shadow-zv-xl backdrop-blur-xl will-change-transform opacity-90';
  element.textContent = label;
  document.body.appendChild(element);

  return {
    moveTo(clientX: number, clientY: number) {
      element.style.transform = `translate3d(${clientX + DRAG_GHOST_OFFSET_X_PX}px, ${
        clientY + DRAG_GHOST_OFFSET_Y_PX
      }px, 0)`;
    },
    destroy() {
      element.remove();
    },
  };
}
