export function resolveTipAnchor(doc: Document, targets: readonly string[]): HTMLElement | null {
  for (let i = 0; i < targets.length; i += 1) {
    const matchedElement = doc.querySelector<HTMLElement>(targets[i])

    if (matchedElement && isTipAnchorVisible(matchedElement)) {
      return matchedElement
    }
  }

  return null
}

function isTipAnchorVisible(element: HTMLElement): boolean {
  if (element.closest('[data-pane-hidden]')) {
    return false
  }

  const boundingBox = element.getBoundingClientRect()

  if (boundingBox.width < 8 || boundingBox.height < 8) {
    return false
  }

  const windowView = element.ownerDocument.defaultView
  if (!windowView) {
    return true
  }

  const isVerticallyInBounds = boundingBox.bottom > 0 && boundingBox.top < windowView.innerHeight
  const isHorizontallyInBounds = boundingBox.right > 0 && boundingBox.left < windowView.innerWidth

  return isVerticallyInBounds && isHorizontallyInBounds
}
