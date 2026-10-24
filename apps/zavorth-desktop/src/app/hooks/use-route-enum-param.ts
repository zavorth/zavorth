import { useCallback, useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router'

export function useRouteEnumParam<T extends string>(
  queryParamKey: string,
  acceptableValues: readonly T[],
  fallbackValue: T
): [T, (nextValue: T) => void] {
  const { hash, pathname, search } = useLocation()
  const routerNavigate = useNavigate()

  const resolvedValue = useMemo<T>(() => {
    const rawQuery = new URLSearchParams(search).get(queryParamKey)
    return rawQuery && acceptableValues.includes(rawQuery as T) ? (rawQuery as T) : fallbackValue
  }, [acceptableValues, fallbackValue, queryParamKey, search])

  const commitValue = useCallback(
    (nextVal: T) => {
      const searchParams = new URLSearchParams(search)

      if (nextVal === fallbackValue) {
        searchParams.delete(queryParamKey)
      } else {
        searchParams.set(queryParamKey, nextVal)
      }

      const queryString = searchParams.toString()
      routerNavigate({ hash, pathname, search: queryString ? `?${queryString}` : '' }, { replace: true })
    },
    [fallbackValue, hash, queryParamKey, routerNavigate, pathname, search]
  )

  return [resolvedValue, commitValue]
}
