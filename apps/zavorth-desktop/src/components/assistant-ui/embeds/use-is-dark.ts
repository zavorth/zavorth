import { useEffect, useState } from 'react'

import { useThemeEpoch } from '@/hooks/use-theme-epoch'

function evaluateDarkThemeActive(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
}

export function useIsDark(): boolean {
  const currentEpoch = useThemeEpoch()
  const [isDarkActive, setIsDarkActive] = useState(evaluateDarkThemeActive)

  useEffect(() => {
    setIsDarkActive(evaluateDarkThemeActive())
  }, [currentEpoch])

  return isDarkActive
}
