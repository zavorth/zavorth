import { useEffect, useState } from 'react'

export function useDelayedTrue(active: boolean, delayMs = 180): boolean {
  const [isDelayedTrue, setIsDelayedTrue] = useState(false)

  useEffect(() => {
    if (!active) {
      setIsDelayedTrue(false)
      return
    }

    const timer = window.setTimeout(() => {
      setIsDelayedTrue(true)
    }, delayMs)

    return () => {
      window.clearTimeout(timer)
    }
  }, [active, delayMs])

  return isDelayedTrue
}
