import { useStore } from '@nanostores/react'
import { useEffect, useRef } from 'react'

import { $activeGatewayProfile } from '@/store/profile'

export function useOnProfileSwitch(onSwitch: () => void): void {
  const currentProfile = useStore($activeGatewayProfile)
  const isFirstMount = useRef(true)

  // eslint-disable-next-line no-restricted-syntax -- deliberate first-mount bypass latch
  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false
      return
    }

    onSwitch()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentProfile])
}
