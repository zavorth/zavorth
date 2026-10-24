import { useEffect, useState } from 'react'

import { useThemeEpoch } from '@/hooks/use-theme-epoch'

const checkIsDark = () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark')

export function useIsDark(): boolean {
  const epoch = useThemeEpoch()
  const [isDark, setIsDark] = useState(checkIsDark)

  useEffect(() => {
    setIsDark(checkIsDark())
  }, [epoch])

  return isDark
}
