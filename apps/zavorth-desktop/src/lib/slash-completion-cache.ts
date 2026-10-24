import { atom } from 'nanostores'
import { queryClient } from '@/lib/query-client'
import { $activeGatewayProfile, normalizeProfileKey } from '@/store/profile'

const SLASH_COMPLETIONS_KEY = 'slash-completions'
const SLASH_COMPLETIONS_TTL_MS = 60 * 60_000

export function cachedSlashCompletion<T>(cacheKey: string, loader: () => Promise<T>): Promise<T> {
  return queryClient.fetchQuery({
    queryKey: [SLASH_COMPLETIONS_KEY, cacheKey],
    queryFn: loader,
    gcTime: SLASH_COMPLETIONS_TTL_MS,
    staleTime: SLASH_COMPLETIONS_TTL_MS,
    retry: false
  })
}

export function hasCachedSlashCompletion(cacheKey: string): boolean {
  const queryState = queryClient.getQueryState([SLASH_COMPLETIONS_KEY, cacheKey])
  return (
    queryState?.data !== undefined &&
    Date.now() - queryState.dataUpdatedAt < SLASH_COMPLETIONS_TTL_MS
  )
}

export function peekCachedSlashCompletion<T>(cacheKey: string): T | undefined {
  return hasCachedSlashCompletion(cacheKey)
    ? queryClient.getQueryData<T>([SLASH_COMPLETIONS_KEY, cacheKey])
    : undefined
}

const PATH_COMPLETIONS_KEY = 'path-completions'
const PATH_COMPLETIONS_TTL_MS = 15_000

export function cachedPathCompletion<T>(cacheKey: string, loader: () => Promise<T>): Promise<T> {
  return queryClient.fetchQuery({
    queryKey: [PATH_COMPLETIONS_KEY, cacheKey],
    queryFn: loader,
    gcTime: PATH_COMPLETIONS_TTL_MS,
    staleTime: PATH_COMPLETIONS_TTL_MS,
    retry: false
  })
}

export function hasCachedPathCompletion(cacheKey: string): boolean {
  const queryState = queryClient.getQueryState([PATH_COMPLETIONS_KEY, cacheKey])
  return (
    queryState?.data !== undefined &&
    Date.now() - queryState.dataUpdatedAt < PATH_COMPLETIONS_TTL_MS
  )
}

export const $slashCompletionsEpoch = atom<number>(0)

export function invalidateSlashCompletions(): void {
  void queryClient.invalidateQueries({ queryKey: [SLASH_COMPLETIONS_KEY] })
  $slashCompletionsEpoch.set($slashCompletionsEpoch.get() + 1)
}

let trackedProfileSnapshot: string | null = null

$activeGatewayProfile.subscribe(activeProfile => {
  const normalizedKey = normalizeProfileKey(activeProfile)

  if (trackedProfileSnapshot !== null && trackedProfileSnapshot !== normalizedKey) {
    invalidateSlashCompletions()
  }

  trackedProfileSnapshot = normalizedKey
})
