import { useEffect, useRef, useState } from 'react'

import { useViewedInterval } from '@/hooks/use-viewed-interval'

const startTimestampsRegistry = new Map<string, number>()
const finishedDurationsRegistry = new Map<string, number>()

function resolveStartTimestamp(key?: string): number {
  if (!key) {
    return Date.now()
  }

  const existingTimestamp = startTimestampsRegistry.get(key)
  if (existingTimestamp !== undefined) {
    return existingTimestamp
  }

  const currentNow = Date.now()
  startTimestampsRegistry.set(key, currentNow)
  return currentNow
}

export function formatElapsed(seconds: number): string {
  if (seconds < 60) {
    return `${seconds}s`
  }

  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = String(seconds % 60).padStart(2, '0')
  return `${minutes}:${remainingSeconds}`
}

export function useElapsedSeconds(active = true, timerKey?: string, since?: number): number {
  const originTimestampRef = useRef(since ?? resolveStartTimestamp(timerKey))
  const previousKeyRef = useRef(timerKey)
  const [elapsedSeconds, setElapsedSeconds] = useState(() =>
    Math.max(0, Math.floor((Date.now() - originTimestampRef.current) / 1000))
  )

  if (previousKeyRef.current !== timerKey) {
    originTimestampRef.current = since ?? resolveStartTimestamp(timerKey)
    previousKeyRef.current = timerKey
  }

  useEffect(() => {
    if (since !== undefined) {
      originTimestampRef.current = since
    } else if (timerKey) {
      originTimestampRef.current = resolveStartTimestamp(timerKey)
    }

    if (active) {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - originTimestampRef.current) / 1000)))
    }
  }, [active, since, timerKey])

  useViewedInterval(
    () => setElapsedSeconds(Math.max(0, Math.floor((Date.now() - originTimestampRef.current) / 1000))),
    1000,
    active
  )

  return elapsedSeconds
}

export function useMeasuredDuration(active: boolean, timerKey: string): null | number {
  const currentElapsed = useElapsedSeconds(active, timerKey)
  const [isObserving, setIsObserving] = useState(false)
  const [persistedDuration, setPersistedDuration] = useState<null | number>(
    () => finishedDurationsRegistry.get(timerKey) ?? null
  )

  useEffect(() => {
    if (active) {
      setIsObserving(true)
    } else if (isObserving) {
      const recordedDuration = Math.max(
        currentElapsed,
        Math.floor((Date.now() - resolveStartTimestamp(timerKey)) / 1000)
      )

      setIsObserving(false)
      finishedDurationsRegistry.set(timerKey, recordedDuration)
      setPersistedDuration(recordedDuration)
    }
  }, [active, currentElapsed, timerKey, isObserving])

  return persistedDuration
}

export function __resetElapsedTimerRegistryForTests() {
  startTimestampsRegistry.clear()
  finishedDurationsRegistry.clear()
}
