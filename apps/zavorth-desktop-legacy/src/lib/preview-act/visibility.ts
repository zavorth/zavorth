export interface VisibilityKit {
  onScreen(el: Element): boolean
  shown(el: Element): boolean
  visible(el: Element): boolean
}

export function visibilityKit(doc: Document, win: Window | null): VisibilityKit {
  const onScreen = (el: Element): boolean => {
    if (!win) {
      return false
    }

    const rect = el.getBoundingClientRect()
    if (rect.right <= 0 || rect.bottom <= 0 || rect.left >= win.innerWidth || rect.top >= win.innerHeight) {
      return false
    }

    const isFullWrapper = rect.width >= win.innerWidth * 0.95 && rect.height >= win.innerHeight * 0.9
    return !isFullWrapper
  }

  const shown = (el: Element): boolean => {
    const checkFn = (el as Element & { checkVisibility?: (opts: { checkOpacity?: boolean; checkVisibilityCSS?: boolean }) => boolean })
      .checkVisibility

    if (typeof checkFn === 'function' && !checkFn.call(el, { checkOpacity: true, checkVisibilityCSS: true })) {
      return false
    }

    const style = win && win.getComputedStyle ? win.getComputedStyle(el) : null
    if (style) {
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
        return false
      }

      if ((style.clip && style.clip !== 'auto') || (style.clipPath || '').includes('inset(50%')) {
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

    const rect = el.getBoundingClientRect()
    if (rect.right <= 0 || rect.bottom <= 0) {
      return false
    }

    if (rect.width < 3 || rect.height < 3) {
      return false
    }

    const midX = rect.left + rect.width / 2
    const midY = rect.top + rect.height / 2

    const hitTest = (doc as Document & { elementFromPoint?: (x: number, y: number) => Element | null }).elementFromPoint

    if (
      typeof hitTest === 'function' &&
      win &&
      midX >= 0 &&
      midY >= 0 &&
      midX < win.innerWidth &&
      midY < win.innerHeight
    ) {
      const topTarget = hitTest.call(doc, midX, midY)
      if (!topTarget || !(topTarget === el || el.contains(topTarget) || topTarget.contains(el))) {
        return false
      }
    }

    return true
  }

  return {
    onScreen,
    shown,
    visible
  }
}
