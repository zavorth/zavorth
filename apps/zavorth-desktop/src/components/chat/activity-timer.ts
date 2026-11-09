import { useEffect, useRef, useState } from 'react'
import { useViewedInterval } from '@/hooks/use-viewed-interval'

const timerRegistry = new Map<string, number>()
const measuredDurationRegistry = new Map<string, number>()

function resolveStartTime(key?: string): number {
  if (!key) {
    return Date.now()
  }

  const existingTime = timerRegistry.get(key)
  if (existingTime !== undefined) {
    return existingTime
  }

  const currentTime = Date.now()
  timerRegistry.set(key, currentTime)
  return currentTime
}

export function formatElapsed(seconds: number): string {
  if (seconds < 60) {
    return `${seconds}s`
  }

  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = String(seconds % 60).padStart(2, '0')
  return `${minutes}:${remainingSeconds}`
}

export function useElapsedSeconds(
  active = true,
  timerKey?: string,
  since?: number
): number {
  const originTimestamp = useRef(since ?? resolveStartTime(timerKey))
  const cachedKey = useRef(timerKey)
  const [elapsedSeconds, setElapsedSeconds] = useState(() =>
    Math.max(0, Math.floor((Date.now() - originTimestamp.current) / 1000))
  )

  if (cachedKey.current !== timerKey) {
    originTimestamp.current = since ?? resolveStartTime(timerKey)
    cachedKey.current = timerKey
  }

  useEffect(() => {
    if (since !== undefined) {
      originTimestamp.current = since
    } else if (timerKey) {
      originTimestamp.current = resolveStartTime(timerKey)
    }

    if (active) {
      setElapsedSeconds(
        Math.max(0, Math.floor((Date.now() - originTimestamp.current) / 1000))
      )
    }
  }, [active, since, timerKey])

  useViewedInterval(
    () => {
      setElapsedSeconds(
        Math.max(0, Math.floor((Date.now() - originTimestamp.current) / 1000))
      )
    },
    1000,
    active
  )

  return elapsedSeconds
}

export function useMeasuredDuration(
  active: boolean,
  timerKey: string
): null | number {
  const currentElapsed = useElapsedSeconds(active, timerKey)
  const [isObserving, setIsObserving] = useState(false)
  const [persistedDuration, setPersistedDuration] = useState<null | number>(
    () => measuredDurationRegistry.get(timerKey) ?? null
  )

  useEffect(() => {
    if (active) {
      setIsObserving(true)
    } else if (isObserving) {
      const finalDuration = Math.max(
        currentElapsed,
        Math.floor((Date.now() - resolveStartTime(timerKey)) / 1000)
      )

      setIsObserving(false)
      measuredDurationRegistry.set(timerKey, finalDuration)
      setPersistedDuration(finalDuration)
    }
  }, [active, currentElapsed, timerKey, isObserving])

  return persistedDuration
}

export function __resetElapsedTimerRegistryForTests(): void {
  timerRegistry.clear()
  measuredDurationRegistry.clear()
}
