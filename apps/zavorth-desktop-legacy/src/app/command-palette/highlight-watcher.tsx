import { useCommandState } from 'cmdk'
import { useEffect, useRef } from 'react'

export interface HighlightWatcherProps {
  onValue: (value: string) => void
}

export function HighlightWatcher({ onValue }: HighlightWatcherProps): null {
  const highlightedValue = useCommandState(state => state.value)
  const callbackRef = useRef(onValue)
  callbackRef.current = onValue

  useEffect(() => {
    callbackRef.current(highlightedValue)
  }, [highlightedValue])

  return null
}
