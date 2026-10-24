export interface VisibilityKit {
  onScreen(el: Element): boolean
  shown(el: Element): boolean
  visible(el: Element): boolean
}

export function visibilityKit(doc: Document, win: null | Window): VisibilityKit {
  const onScreen = (el: Element): boolean => {
    if (!win) {
      return false
    }

    const bounds = el.getBoundingClientRect()

    if (bounds.right <= 0 || bounds.bottom <= 0 || bounds.left >= win.innerWidth || bounds.top >= win.innerHeight) {
      return false
    }

    const isOversizedWrapper = bounds.width >= win.innerWidth * 0.95 && bounds.height >= win.innerHeight * 0.9
    return !isOversizedWrapper
  }

  const shown = (el: Element): boolean => {
    const nativeCheckVisibility = (el as Element & { checkVisibility?: (options: object) => boolean }).checkVisibility

    if (
      typeof nativeCheckVisibility === 'function' &&
      !nativeCheckVisibility.call(el, { checkOpacity: true, checkVisibilityCSS: true })
    ) {
      return false
    }

    const computed = win && win.getComputedStyle ? win.getComputedStyle(el) : null

    if (computed) {
      if (computed.display === 'none' || computed.visibility === 'hidden' || computed.opacity === '0') {
        return false
      }

      if ((computed.clip && computed.clip !== 'auto') || (computed.clipPath || '').indexOf('inset(50%') !== -1) {
        return false
      }
    }

    return true
  }

  const visible = (el: Element): boolean => {
    if (!shown(el)) {
      return false
    }

    if (el.closest('[aria-hidden="true"], [inert]')) {
      return false
    }

    const bounding = el.getBoundingClientRect()

    if (bounding.right <= 0 || bounding.bottom <= 0) {
      return false
    }

    if (bounding.width < 3 || bounding.height < 3) {
      return false
    }

    const centerX = bounding.left + bounding.width / 2
    const centerY = bounding.top + bounding.height / 2

    const nativeElementFromPoint = (
      doc as Document & { elementFromPoint?: (x: number, y: number) => Element | null }
    ).elementFromPoint

    if (
      typeof nativeElementFromPoint === 'function' &&
      win &&
      centerX >= 0 &&
      centerY >= 0 &&
      centerX < win.innerWidth &&
      centerY < win.innerHeight
    ) {
      const surfaceElement = nativeElementFromPoint.call(doc, centerX, centerY)

      if (!surfaceElement || !(surfaceElement === el || el.contains(surfaceElement) || surfaceElement.contains(el))) {
        return false
      }
    }

    return true
  }

  return { onScreen, shown, visible }
}
