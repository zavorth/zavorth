import { useEffect, useState } from 'react'

export function useDebounced<T>(inputValue: T, delayMs: number): T {
  const [debouncedValue, setDebouncedValue] = useState(inputValue)

  useEffect(() => {
    const timerHandle = setTimeout(() => setDebouncedValue(inputValue), delayMs)
    return () => clearTimeout(timerHandle)
  }, [inputValue, delayMs])

  return debouncedValue
}
