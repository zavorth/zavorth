import { useEffect } from 'react'
import { useSearchParams } from 'react-router'

interface DeepLinkHighlightOptions {
  readonly param: string
  readonly ready: (target: string) => boolean
  readonly elementId: (target: string) => string
  readonly onResolve?: (target: string) => void
  readonly block?: ScrollLogicalPosition
}

function useSafeSearchParams(): ReturnType<typeof useSearchParams> {
  try {
    return useSearchParams()
  } catch {
    return [new URLSearchParams(), () => undefined]
  }
}

/**
 * Handles navigation deep links by scrolling into and flashing the targeted DOM row,
 * gracefully clearing URL query parameters once resolution finishes.
 */
export function useDeepLinkHighlight({
  param,
  ready,
  elementId,
  onResolve,
  block = 'center',
}: DeepLinkHighlightOptions): string | null {
  const [params, setParams] = useSafeSearchParams()
  const targetId = params.get(param)

  useEffect(() => {
    if (!targetId || !ready(targetId)) {
      return
    }

    onResolve?.(targetId)

    let isDisposed = false
    let timerHandle = 0
    let retryCount = 0

    const executeScrollAndFlash = () => {
      if (isDisposed) {
        return
      }

      const matchedElement = document.getElementById(elementId(targetId))

      if (matchedElement) {
        matchedElement.scrollIntoView({ behavior: 'smooth', block })

        if (!matchedElement.hasAttribute('tabindex')) {
          matchedElement.tabIndex = -1
        }

        matchedElement.focus({ preventScroll: true })
        matchedElement.classList.add('setting-field-highlight')
        window.setTimeout(() => matchedElement.classList.remove('setting-field-highlight'), 1600)

        setParams(
          previousParams => {
            const updated = new URLSearchParams(previousParams)
            updated.delete(param)
            return updated
          },
          { replace: true }
        )
        return
      }

      if (retryCount++ < 20) {
        timerHandle = window.setTimeout(executeScrollAndFlash, 80)
      }
    }

    timerHandle = window.setTimeout(executeScrollAndFlash, 80)

    return () => {
      isDisposed = true
      window.clearTimeout(timerHandle)
    }
  }, [block, elementId, onResolve, param, ready, setParams, targetId])

  return targetId
}
