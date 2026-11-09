import { useCallback, useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router'

export function useRouteEnumParam<T extends string>(
  key: string,
  values: readonly T[],
  fallback: T
): [T, (next: T) => void] {
  const { hash, pathname, search } = useLocation()
  const navigateDispatcher = useNavigate()

  const currentValue = useMemo<T>(() => {
    const rawParam = new URLSearchParams(search).get(key)
    return rawParam && values.includes(rawParam as T) ? (rawParam as T) : fallback
  }, [fallback, key, search, values])

  const setCurrentValue = useCallback(
    (next: T) => {
      const searchParams = new URLSearchParams(search)

      if (next === fallback) {
        searchParams.delete(key)
      } else {
        searchParams.set(key, next)
      }

      const queryString = searchParams.toString()
      navigateDispatcher(
        { hash, pathname, search: queryString ? `?${queryString}` : '' },
        { replace: true }
      )
    },
    [fallback, hash, key, navigateDispatcher, pathname, search]
  )

  return [currentValue, setCurrentValue]
}
