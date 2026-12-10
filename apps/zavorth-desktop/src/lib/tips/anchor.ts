function isAnchorVisible(element: HTMLElement): boolean {
  if (element.closest('[data-pane-hidden]')) {
    return false;
  }

  const box = element.getBoundingClientRect();
  if (box.width < 8 || box.height < 8) {
    return false;
  }

  const view = element.ownerDocument.defaultView;
  if (!view) {
    return true;
  }

  return box.bottom > 0 && box.top < view.innerHeight && box.right > 0 && box.left < view.innerWidth;
}

/**
 * Resolves the first visible anchor in a preference list.
 *
 * The anchor is re-resolved while a tip is on screen: a re-render replaces the
 * node, a pane closes, a route changes. Following the selector is the
 * difference between an arrow that tracks its subject and one left pointing at
 * empty screen.
 */
export function resolveTipAnchor(doc: Document, targets: readonly string[]): HTMLElement | null {
  for (const selector of targets) {
    const candidate = doc.querySelector<HTMLElement>(selector);
    if (candidate && isAnchorVisible(candidate)) {
      return candidate;
    }
  }

  return null;
}
