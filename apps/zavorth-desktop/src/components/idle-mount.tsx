import { type ReactNode, useEffect, useState } from 'react'

export function IdleMount({ children, timeout = 2000 }: { children: ReactNode; timeout?: number }) {
  const [isMountReady, setIsMountReady] = useState(typeof requestIdleCallback !== 'function')

  useEffect(() => {
    if (isMountReady) {
      return undefined
    }

    const idleId = requestIdleCallback(() => setIsMountReady(true), { timeout })

    return () => cancelIdleCallback(idleId)
  }, [isMountReady, timeout])

  return isMountReady ? <>{children}</> : null
}
