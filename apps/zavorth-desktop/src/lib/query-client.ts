import { QueryClient, type QueryKey } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: 60_000
    }
  }
})

export const writeCache =
  <T>(key: QueryKey) =>
  (next: T | undefined | ((prev: T | undefined) => T | undefined)): void =>
    void queryClient.setQueryData<T>(key, next)

const GLOBAL_NON_PROFILE_QUERY_ROOTS = new Set<string>([
  'billing',
  'contrib-logs-tail',
  'marketplace-themes',
  'marketplace-themes-settings',
  'onboarding-model-options',
  'public-catalog'
])

export function invalidateProfileScopedQueries(): void {
  void queryClient.invalidateQueries({
    predicate: query => {
      const topKey = query.queryKey[0]
      return typeof topKey !== 'string' || !GLOBAL_NON_PROFILE_QUERY_ROOTS.has(topKey)
    }
  })
}
