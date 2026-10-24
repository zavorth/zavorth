import { useCallback, useEffect, useRef } from 'react'

import { prewarmProfileBackend } from '@/store/profile'

const PROFILE_PREWARM_DWELL_TIME_MS = 120

export function useProfilePrewarm(profileName: string | null | undefined) {
  const dwellTimerRef = useRef<number | null>(null)
  const profileNameRef = useRef(profileName)
  profileNameRef.current = profileName

  const cancelPrewarm = useCallback(() => {
    if (dwellTimerRef.current !== null) {
      clearTimeout(dwellTimerRef.current)
      dwellTimerRef.current = null
    }
  }, [])

  useEffect(() => cancelPrewarm, [cancelPrewarm])

  const startPrewarm = useCallback(() => {
    cancelPrewarm()
    dwellTimerRef.current = window.setTimeout(() => {
      dwellTimerRef.current = null
      prewarmProfileBackend(profileNameRef.current || 'default')
    }, PROFILE_PREWARM_DWELL_TIME_MS)
  }, [cancelPrewarm])

  return { cancelPrewarm, startPrewarm }
}
