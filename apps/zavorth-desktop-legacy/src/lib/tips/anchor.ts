function isAnchorVisible(element: HTMLElement): boolean {
  if (element.closest('[data-pane-hidden]')) {
    return false
  }

  const box = element.getBoundingClientRect()
  if (box.width < 8 || box.height < 8) {
    return false
  }

  const view = element.ownerDocument.defaultView
  if (!view) {
    return true
  }

  return box.bottom > 0 && box.top < view.innerHeight && box.right > 0 && box.left < view.innerWidth
}

export function resolveTipAnchor(doc: Document, targets: readonly string[]): HTMLElement | null {
  for (const selector of targets) {
    const candidate = doc.querySelector<HTMLElement>(selector)
    if (candidate && isAnchorVisible(candidate)) {
      return candidate
    }
  }

  return null
}
