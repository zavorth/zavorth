export interface ContextMenuDomTarget {
  readonly dialogPortalContainer: HTMLElement | null
  readonly editable: HTMLElement | null
  readonly linkUrl: string
  readonly imageUrl: string
  readonly onImage: boolean
  readonly selectionText: string
}

function resolveEditableElement(targetNode: Element | null): HTMLElement | null {
  if (!targetNode) {
    return null
  }

  if (targetNode instanceof HTMLInputElement || targetNode instanceof HTMLTextAreaElement) {
    return targetNode.disabled || targetNode.readOnly ? null : targetNode
  }

  const contentEditableAncestor = targetNode.closest('[contenteditable]')

  return contentEditableAncestor instanceof HTMLElement && contentEditableAncestor.isContentEditable
    ? contentEditableAncestor
    : null
}

export function resolveDomTarget(targetElement: Element | null): ContextMenuDomTarget {
  const enclosingAnchor = targetElement?.closest('a[href]')
  const modalContentContainer = targetElement?.closest('[data-slot="dialog-content"]')
  const targetImage = targetElement?.closest('img')
  const rawHref = enclosingAnchor?.getAttribute('href')?.trim() ?? ''

  return {
    dialogPortalContainer: modalContentContainer instanceof HTMLElement ? modalContentContainer : null,
    editable: resolveEditableElement(targetElement),
    linkUrl: rawHref === '#' ? '' : rawHref,
    imageUrl: targetImage instanceof HTMLImageElement ? targetImage.currentSrc || targetImage.src : '',
    onImage: Boolean(targetImage),
    selectionText: window.getSelection()?.toString().trim() ?? ''
  }
}

export function isWebUrl(urlCandidate: string): boolean {
  return /^https?:\/\//i.test(urlCandidate)
}
