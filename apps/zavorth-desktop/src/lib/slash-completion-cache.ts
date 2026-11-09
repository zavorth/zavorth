import { atom } from 'nanostores'

import { queryClient } from '@/lib/query-client'
import { $activeGatewayProfile, normalizeProfileKey } from '@/store/profile'

const SLASH_COMPLETIONS_KEY = 'slash-completions'
const SLASH_COMPLETIONS_TTL_MS = 60 * 60_000

export function cachedSlashCompletion<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  return queryClient.fetchQuery({
    queryKey: [SLASH_COMPLETIONS_KEY, key],
    queryFn: fetcher,
    gcTime: SLASH_COMPLETIONS_TTL_MS,
    staleTime: SLASH_COMPLETIONS_TTL_MS,
    retry: false
  })
}

export function hasCachedSlashCompletion(key: string): boolean {
  const queryState = queryClient.getQueryState([SLASH_COMPLETIONS_KEY, key])
  return (
    queryState?.data !== undefined &&
    Date.now() - queryState.dataUpdatedAt < SLASH_COMPLETIONS_TTL_MS
  )
}

export function peekCachedSlashCompletion<T>(key: string): T | undefined {
  if (!hasCachedSlashCompletion(key)) {
    return undefined
  }
  return queryClient.getQueryData<T>([SLASH_COMPLETIONS_KEY, key])
}

const PATH_COMPLETIONS_KEY = 'path-completions'
const PATH_COMPLETIONS_TTL_MS = 15_000

export function cachedPathCompletion<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  return queryClient.fetchQuery({
    queryKey: [PATH_COMPLETIONS_KEY, key],
    queryFn: fetcher,
    gcTime: PATH_COMPLETIONS_TTL_MS,
    staleTime: PATH_COMPLETIONS_TTL_MS,
    retry: false
  })
}

export function hasCachedPathCompletion(key: string): boolean {
  const queryState = queryClient.getQueryState([PATH_COMPLETIONS_KEY, key])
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

let activeProfileSnapshot: string | null = null

$activeGatewayProfile.subscribe(activeProfile => {
  const normalizedKey = normalizeProfileKey(activeProfile)

  if (activeProfileSnapshot !== null && activeProfileSnapshot !== normalizedKey) {
    invalidateSlashCompletions()
  }

  activeProfileSnapshot = normalizedKey
})
