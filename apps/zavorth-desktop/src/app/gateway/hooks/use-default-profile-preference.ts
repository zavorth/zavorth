import { useEffect } from 'react'

import { refreshDefaultProfile, subscribeDefaultProfile } from '@/store/default-profile'

export function useDefaultProfilePreference(): void {
  useEffect(() => {
    const deregisterListener = subscribeDefaultProfile()
    void refreshDefaultProfile().catch(() => undefined)
    return deregisterListener
  }, [])
}
