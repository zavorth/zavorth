import { useCommandState } from 'cmdk'
import { useEffect, useRef } from 'react'

export interface HighlightWatcherProps {
  readonly onValue: (value: string) => void
}

export function HighlightWatcher({ onValue }: HighlightWatcherProps): null {
  const activeValue = useCommandState(state => state.value)
  const callbackRef = useRef(onValue)
  callbackRef.current = onValue

  useEffect(() => {
    callbackRef.current(activeValue)
  }, [activeValue])

  return null
}
