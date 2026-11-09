import { type RefObject, useEffect, useState } from 'react'
import { hudTranscriptHeight } from './layout'

const HUD_SHEET_OVERHANG_PX = 12

export function useHudTranscriptBand(rootRef: RefObject<HTMLDivElement | null>): boolean {
  const [isWindowFilled, setIsWindowFilled] = useState(false)

  useEffect(() => {
    const rootContainer = rootRef.current
    if (!rootContainer) {
      return
    }

    let activeViewportElement: HTMLElement | null = null
    const resizeObserver = new ResizeObserver(() => performMeasurement())

    const performMeasurement = () => {
      const candidateViewport =
        activeViewportElement ??
        rootContainer.querySelector<HTMLElement>('[data-slot="aui_thread-viewport"]')

      if (candidateViewport !== activeViewportElement) {
        activeViewportElement = candidateViewport

        if (candidateViewport) {
          resizeObserver.observe(candidateViewport)
          if (candidateViewport.firstElementChild) {
            resizeObserver.observe(candidateViewport.firstElementChild)
          }
        }
      }

      const messageRowNodes = candidateViewport?.querySelectorAll<HTMLElement>(
        '[data-slot="aui_thread-content"] > [data-slot="aui_message-group"], [data-slot="aui_thread-content"] > *:not([data-slot])'
      )

      const textBoundingHeight = !messageRowNodes?.length
        ? 0
        : Math.max(
            0,
            messageRowNodes[messageRowNodes.length - 1].getBoundingClientRect().bottom -
              messageRowNodes[0].getBoundingClientRect().top
          )

      const contentHeightSpan =
        textBoundingHeight < 1 ? 0 : textBoundingHeight + HUD_SHEET_OVERHANG_PX

      const composerDockElement = rootContainer.querySelector<HTMLElement>(
        '[data-slot="composer-dock"]'
      )
      const composerHeight = composerDockElement?.getBoundingClientRect().height ?? 0

      const computedVisibleHeight = hudTranscriptHeight({
        barHeight: composerHeight,
        contentHeight: contentHeightSpan,
        viewportHeight: window.innerHeight
      })

      rootContainer.style.setProperty('--hud-band-height', `${computedVisibleHeight}px`)

      if (composerDockElement) {
        resizeObserver.observe(composerDockElement)
        rootContainer.style.setProperty(
          '--hud-bar-height',
          `${Math.round(composerHeight)}px`
        )
      }

      setIsWindowFilled(composerHeight + computedVisibleHeight >= window.innerHeight - 1)
    }

    performMeasurement()

    const initializationInterval = window.setInterval(() => {
      if (activeViewportElement) {
        window.clearInterval(initializationInterval)
        return
      }
      performMeasurement()
    }, 500)

    window.addEventListener('resize', performMeasurement)

    return () => {
      window.clearInterval(initializationInterval)
      window.removeEventListener('resize', performMeasurement)
      resizeObserver.disconnect()
    }
  }, [rootRef])

  return isWindowFilled
}
