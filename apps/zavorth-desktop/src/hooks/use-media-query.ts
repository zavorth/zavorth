import { useEffect, useState } from 'react'

export const matchesQuery = (mediaQueryString: string): boolean => {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return false
  }
  return window.matchMedia(mediaQueryString).matches
}

export const prefersReducedMotion = (): boolean => {
  return matchesQuery('(prefers-reduced-motion: reduce)')
}

export function useMediaQuery(mediaQueryString: string): boolean {
  const [isMatching, setIsMatching] = useState(() => matchesQuery(mediaQueryString))

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return
    }

    const queryList = window.matchMedia(mediaQueryString)
    const updateMatch = () => setIsMatching(queryList.matches)

    setIsMatching(queryList.matches)
    queryList.addEventListener('change', updateMatch)

    return () => {
      queryList.removeEventListener('change', updateMatch)
    }
  }, [mediaQueryString])

  return isMatching
}
