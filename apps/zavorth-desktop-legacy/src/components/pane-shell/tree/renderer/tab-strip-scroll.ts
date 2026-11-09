import { type RefObject, useLayoutEffect } from 'react'

export interface TabStripGeometry {
  clientWidth: number
  last: boolean
  scrollLeft: number
  scrollWidth: number
  tabEnd: number
  tabStart: number
}

export function tabStripScrollLeft({
  clientWidth,
  last,
  scrollLeft,
  scrollWidth,
  tabEnd,
  tabStart
}: TabStripGeometry): number {
  const maximumOffset = Math.max(0, scrollWidth - clientWidth)

  if (last) {
    return maximumOffset
  }

  if (tabStart < scrollLeft) {
    return Math.min(tabStart, maximumOffset)
  }

  if (tabEnd > scrollLeft + clientWidth) {
    return Math.min(tabEnd - clientWidth, maximumOffset)
  }

  return Math.min(scrollLeft, maximumOffset)
}

export interface UseActiveTabVisibleOptions {
  enabled: boolean
  last: boolean
  tabCount: number
}

export function useActiveTabVisible(
  scrollerRef: RefObject<HTMLDivElement | null>,
  activeId: string,
  options: UseActiveTabVisibleOptions
): void {
  const { enabled, last, tabCount } = options

  useLayoutEffect(() => {
    const scrollerElement = scrollerRef.current
    if (!enabled || !scrollerElement) {
      return
    }

    const tabElement = scrollerElement.querySelector<HTMLElement>(
      `[data-tree-tab="${CSS.escape(activeId)}"]`
    )
    if (!tabElement) {
      return
    }

    const viewRect = scrollerElement.getBoundingClientRect()
    const tabRect = tabElement.getBoundingClientRect()
    const tabOffsetStart = tabRect.left - viewRect.left + scrollerElement.scrollLeft

    const computedScroll = tabStripScrollLeft({
      clientWidth: scrollerElement.clientWidth,
      last,
      scrollLeft: scrollerElement.scrollLeft,
      scrollWidth: scrollerElement.scrollWidth,
      tabEnd: tabOffsetStart + tabRect.width,
      tabStart: tabOffsetStart
    })

    if (computedScroll !== scrollerElement.scrollLeft) {
      scrollerElement.scrollLeft = computedScroll
    }
  }, [activeId, enabled, last, scrollerRef, tabCount])
}
