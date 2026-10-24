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
  const maxScroll = Math.max(0, scrollWidth - clientWidth)

  if (last) {
    return maxScroll
  }

  if (tabStart < scrollLeft) {
    return Math.min(tabStart, maxScroll)
  }

  if (tabEnd > scrollLeft + clientWidth) {
    return Math.min(tabEnd - clientWidth, maxScroll)
  }

  return Math.min(scrollLeft, maxScroll)
}

export function useActiveTabVisible(
  scrollerRef: RefObject<HTMLDivElement | null>,
  activeId: string,
  { enabled, last, tabCount }: { enabled: boolean; last: boolean; tabCount: number }
): void {
  useLayoutEffect(() => {
    const scrollerElement = scrollerRef.current

    if (!enabled || !scrollerElement) {
      return
    }

    const activeTabElement = scrollerElement.querySelector<HTMLElement>(
      `[data-tree-tab="${CSS.escape(activeId)}"]`
    )

    if (!activeTabElement) {
      return
    }

    const containerBox = scrollerElement.getBoundingClientRect()
    const tabBox = activeTabElement.getBoundingClientRect()
    const tabStartPosition = tabBox.left - containerBox.left + scrollerElement.scrollLeft

    const targetScrollLeft = tabStripScrollLeft({
      clientWidth: scrollerElement.clientWidth,
      last,
      scrollLeft: scrollerElement.scrollLeft,
      scrollWidth: scrollerElement.scrollWidth,
      tabEnd: tabStartPosition + tabBox.width,
      tabStart: tabStartPosition
    })

    if (targetScrollLeft !== scrollerElement.scrollLeft) {
      scrollerElement.scrollLeft = targetScrollLeft
    }
  }, [activeId, enabled, last, scrollerRef, tabCount])
}
