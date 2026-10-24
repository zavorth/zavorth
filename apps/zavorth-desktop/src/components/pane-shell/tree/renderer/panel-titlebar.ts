import { type RefObject, useCallback, useLayoutEffect, useState } from 'react'

import { TITLEBAR_CHROME_CHANGED_EVENT } from '@/app/shell/titlebar'
import { useResizeObserver } from '@/hooks/use-resize-observer'
import { $connection } from '@/store/session'

function generateChromeCacheKey(
  conn: { isFullscreen?: boolean; windowButtonPosition?: { x: number; y: number } | null } | null
): string {
  if (!conn) {
    return 'none'
  }
  const buttonPosition = conn.windowButtonPosition
  const positionSegment = buttonPosition ? `${buttonPosition.x},${buttonPosition.y}` : 'none'
  return `${Boolean(conn.isFullscreen)}:${positionSegment}`
}

export function usePanelTitlebar(
  panelRef: RefObject<HTMLElement | null>,
  isEnabled: boolean,
  isMinimized: boolean
): boolean {
  const [shouldRenderBelowControls, setShouldRenderBelowControls] = useState(true)

  const measureTitlebarChromeBounds = useCallback(() => {
    const targetElement = panelRef.current

    if (!isEnabled || !targetElement) {
      return
    }

    const elementBounds = targetElement.getBoundingClientRect()
    if (!elementBounds.width) {
      return
    }

    const leftControlsBounds = document
      .querySelector<HTMLElement>('[data-titlebar-cluster="left"]')
      ?.getBoundingClientRect()

    const rightControlsBounds = document
      .querySelector<HTMLElement>('[data-titlebar-cluster="right"]')
      ?.getBoundingClientRect()

    if (!leftControlsBounds || !rightControlsBounds) {
      return
    }

    const leftInset = Math.min(
      elementBounds.width,
      Math.max(0, leftControlsBounds.right + 12 - elementBounds.left)
    )
    const rightInset = Math.min(
      elementBounds.width - leftInset,
      Math.max(0, elementBounds.right - rightControlsBounds.left + 24)
    )

    targetElement.style.setProperty('--panel-titlebar-left', `${leftInset}px`)
    targetElement.style.setProperty('--panel-titlebar-right', `${rightInset}px`)

    const availableInlineSpace = elementBounds.width - leftInset - rightInset
    setShouldRenderBelowControls(isMinimized || availableInlineSpace < 120)
  }, [isEnabled, isMinimized, panelRef])

  useResizeObserver(measureTitlebarChromeBounds, panelRef)

  useLayoutEffect(() => {
    if (!isEnabled) {
      return
    }

    const chromeResizeObserver = new ResizeObserver(measureTitlebarChromeBounds)

    const attachClusterObservers = () => {
      chromeResizeObserver.disconnect()
      const monitoredNodes = document.querySelectorAll('[data-titlebar-cluster], [data-tree-group]')
      for (const node of monitoredNodes) {
        chromeResizeObserver.observe(node)
      }
      measureTitlebarChromeBounds()
    }

    attachClusterObservers()

    let activeChromeKey = generateChromeCacheKey($connection.get())
    const unsubscribeConnection = $connection.subscribe(connectionState => {
      const nextKey = generateChromeCacheKey(connectionState)
      if (nextKey === activeChromeKey) {
        return
      }
      activeChromeKey = nextKey
      attachClusterObservers()
    })

    window.addEventListener('resize', measureTitlebarChromeBounds)
    window.addEventListener(TITLEBAR_CHROME_CHANGED_EVENT, attachClusterObservers)

    return () => {
      chromeResizeObserver.disconnect()
      unsubscribeConnection()
      window.removeEventListener('resize', measureTitlebarChromeBounds)
      window.removeEventListener(TITLEBAR_CHROME_CHANGED_EVENT, attachClusterObservers)
    }
  }, [isEnabled, measureTitlebarChromeBounds])

  return isEnabled && shouldRenderBelowControls
}
