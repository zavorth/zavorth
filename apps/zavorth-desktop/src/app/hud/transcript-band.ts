import { type RefObject, useEffect, useState } from 'react'

import { hudTranscriptHeight } from './layout'

const TRANSCRIPT_OVERHANG_MARGIN_PX = 12

export function useHudTranscriptBand(rootRef: RefObject<HTMLDivElement | null>): boolean {
  const [isWindowFilled, setIsWindowFilled] = useState(false)

  useEffect(() => {
    const rootNode = rootRef.current
    if (!rootNode) {
      return
    }

    let threadViewport: HTMLElement | null = null
    const resizeObserver = new ResizeObserver(() => performMeasurement())

    const performMeasurement = () => {
      const activeViewport =
        threadViewport ?? rootNode.querySelector<HTMLElement>('[data-slot="aui_thread-viewport"]')

      if (activeViewport !== threadViewport) {
        threadViewport = activeViewport

        if (activeViewport) {
          resizeObserver.observe(activeViewport)
          if (activeViewport.firstElementChild) {
            resizeObserver.observe(activeViewport.firstElementChild)
          }
        }
      }

      const messageRows = activeViewport?.querySelectorAll<HTMLElement>(
        '[data-slot="aui_thread-content"] > [data-slot="aui_message-group"], [data-slot="aui_thread-content"] > *:not([data-slot])'
      )

      const renderedTextSpan = !messageRows?.length
        ? 0
        : Math.max(
            0,
            messageRows[messageRows.length - 1].getBoundingClientRect().bottom -
              messageRows[0].getBoundingClientRect().top
          )

      const contentHeightSpan = renderedTextSpan < 1 ? 0 : renderedTextSpan + TRANSCRIPT_OVERHANG_MARGIN_PX

      const dockElement = rootNode.querySelector<HTMLElement>('[data-slot="composer-dock"]')
      const measuredDockHeight = dockElement?.getBoundingClientRect().height ?? 0

      const computedVisibleHeight = hudTranscriptHeight({
        barHeight: measuredDockHeight,
        contentHeight: contentHeightSpan,
        viewportHeight: window.innerHeight
      })

      rootNode.style.setProperty('--hud-band-height', `${computedVisibleHeight}px`)

      if (dockElement) {
        resizeObserver.observe(dockElement)
        rootNode.style.setProperty('--hud-bar-height', `${Math.round(measuredDockHeight)}px`)
      }

      setIsWindowFilled(measuredDockHeight + computedVisibleHeight >= window.innerHeight - 1)
    }

    performMeasurement()

    const initialProbeTimer = window.setInterval(() => {
      if (threadViewport) {
        window.clearInterval(initialProbeTimer)
        return
      }
      performMeasurement()
    }, 500)

    window.addEventListener('resize', performMeasurement)

    return () => {
      window.clearInterval(initialProbeTimer)
      window.removeEventListener('resize', performMeasurement)
      resizeObserver.disconnect()
    }
  }, [rootRef])

  return isWindowFilled
}
