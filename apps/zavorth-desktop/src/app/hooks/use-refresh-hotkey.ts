import { useEffect, useRef } from 'react'

export function useRefreshHotkey(onRefresh: () => void, enabled = true) {
  const refreshCallbackRef = useRef(onRefresh)
  refreshCallbackRef.current = onRefresh

  useEffect(() => {
    if (!enabled) {
      return
    }

    const handleKeydown = (event: KeyboardEvent) => {
      if (event.key !== 'r' && event.key !== 'R') {
        return
      }

      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.repeat) {
        return
      }

      const activeElement = event.target as HTMLElement | null

      if (
        activeElement?.isContentEditable ||
        activeElement instanceof HTMLInputElement ||
        activeElement instanceof HTMLTextAreaElement ||
        activeElement instanceof HTMLSelectElement
      ) {
        return
      }

      event.preventDefault()
      refreshCallbackRef.current()
    }

    window.addEventListener('keydown', handleKeydown)
    return () => window.removeEventListener('keydown', handleKeydown)
  }, [enabled])
}
