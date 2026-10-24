import { useEffect } from 'react'

import { refreshActiveProfile } from '@/store/profile'

export function useProfileRailRefreshOnActive(): void {
  useEffect(() => {
    void refreshActiveProfile()

    const handleWindowActive = () => {
      if (document.visibilityState === 'hidden') {
        return
      }
      void refreshActiveProfile()
    }

    window.addEventListener('focus', handleWindowActive)
    document.addEventListener('visibilitychange', handleWindowActive)

    return () => {
      window.removeEventListener('focus', handleWindowActive)
      document.removeEventListener('visibilitychange', handleWindowActive)
    }
  }, [])
}
