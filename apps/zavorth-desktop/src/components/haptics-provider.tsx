import { useStore } from '@nanostores/react'
import { type ReactNode, useEffect } from 'react'
import { useWebHaptics } from 'web-haptics/react'

import { registerHapticTrigger } from '@/lib/haptics'
import { $hapticsMuted } from '@/store/haptics'

export function HapticsProvider({ children }: { children: ReactNode }) {
  const isMuted = useStore($hapticsMuted)
  const { trigger: hapticTrigger } = useWebHaptics({ debug: true, showSwitch: false })

  useEffect(() => {
    registerHapticTrigger(isMuted ? null : hapticTrigger)

    return () => registerHapticTrigger(null)
  }, [isMuted, hapticTrigger])

  useEffect(() => {
    if (typeof requestIdleCallback !== 'function' || typeof AudioContext === 'undefined') {
      return undefined
    }

    const idleHandle = requestIdleCallback(
      () => {
        try {
          void new AudioContext().close().catch(() => undefined)
        } catch {
          // Headless environments without audio driver
        }
      },
      { timeout: 2000 }
    )

    return () => cancelIdleCallback(idleHandle)
  }, [])

  return <>{children}</>
}
