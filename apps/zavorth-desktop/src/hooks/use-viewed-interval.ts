import { useEffect, useRef } from 'react'

export function useViewedInterval(callback: () => void, intervalMs: number, enabled = true): void {
  const latestCallback = useRef(callback)

  useEffect(() => {
    latestCallback.current = callback
  }, [callback])

  useEffect(() => {
    if (!enabled) {
      return
    }

    let activeTimer: number | null = null

    const stopTimer = () => {
      if (activeTimer !== null) {
        window.clearInterval(activeTimer)
        activeTimer = null
      }
    }

    const evaluateVisibilityAndTick = () => {
      const isDocumentActive = document.visibilityState === 'visible' && document.hasFocus()

      if (!isDocumentActive) {
        stopTimer()
        return
      }

      if (activeTimer === null) {
        latestCallback.current()
        activeTimer = window.setInterval(() => {
          latestCallback.current()
        }, intervalMs)
      }
    }

    window.addEventListener('focus', evaluateVisibilityAndTick)
    window.addEventListener('blur', evaluateVisibilityAndTick)
    document.addEventListener('visibilitychange', evaluateVisibilityAndTick)

    evaluateVisibilityAndTick()

    return () => {
      stopTimer()
      window.removeEventListener('focus', evaluateVisibilityAndTick)
      window.removeEventListener('blur', evaluateVisibilityAndTick)
      document.removeEventListener('visibilitychange', evaluateVisibilityAndTick)
    }
  }, [enabled, intervalMs])
}
