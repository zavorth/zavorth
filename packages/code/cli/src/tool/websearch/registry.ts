import { z } from "zod"
import { Effect, Layer, Context } from "effect"
import { HttpClient } from "effect/unstable/http"
import { Auth } from "@/auth"
import { Provider } from "@/provider"

export const ProviderID = z.string().min(1).brand("ProviderID")
export type ProviderID = z.infer<typeof ProviderID>

export const Query = z.string().min(1).brand("Query")
export type Query = z.infer<typeof Query>

export const ResultLimit = z.number().int().min(1).max(50).brand("ResultLimit")
export type ResultLimit = z.infer<typeof ResultLimit>

export const TimeoutMs = z.number().int().min(500).brand("TimeoutMs")
export type TimeoutMs = z.infer<typeof TimeoutMs>

export const LiveCrawlMode = z.enum(["fallback", "preferred"] as const)
export type LiveCrawlMode = z.infer<typeof LiveCrawlMode>

export const SearchType = z.enum(["auto", "fast", "deep"] as const)
export type SearchType = z.infer<typeof SearchType>

export const SearchOptions = z.object({
  limit: ResultLimit.optional(),
  timeout: TimeoutMs.optional(),
  livecrawl: LiveCrawlMode.optional(),
  type: SearchType.optional(),
  contextMaxCharacters: z.number().int().optional(),
}).brand("SearchOptions")
export type SearchOptions = z.infer<typeof SearchOptions>

export const SearchHit = z.object({
  title: z.string(),
  url: z.string().url(),
  snippet: z.string().optional(),
}).brand("SearchHit")
export type SearchHit = z.infer<typeof SearchHit>

export class SearchResult extends z.Class<SearchResult>("SearchResult")({
  query: Query,
  hits: z.array(SearchHit),
  providerID: ProviderID,
  fromCache: z.boolean().optional(),
}) {}

export class SearchRegistryError extends Error {
  readonly tag = "SearchRegistryError"
  constructor(
    readonly error: QuotaError | ProviderUnavailableError | AllProvidersFailedError | TimeoutExceededError | UnknownFailure,
  ) {
    super(error.message)
  }
}

export class QuotaError extends Error {
  readonly tag = "QuotaError"
  constructor(readonly providerID: ProviderID, readonly message: string) {
    super(`[${providerID}] Quota exceeded: ${message}`)
  }
}

export class ProviderUnavailableError extends Error {
  readonly tag = "ProviderUnavailableError"
  constructor(readonly providerID: ProviderID, readonly reason: string) {
    super(`[${providerID}] Unavailable: ${reason}`)
  }
}

export class AllProvidersFailedError extends Error {
  readonly tag = "AllProvidersFailedError"
  constructor(readonly errors: ReadonlyArray<ProviderError>) {
    const summary = errors.map((e) => `${e.providerID}: ${e.message}`).join("; ")
    super(`All providers failed: ${summary}`)
  }
}

export class TimeoutExceededError extends Error {
  readonly tag = "TimeoutExceededError"
  constructor(readonly providerID: ProviderID, readonly timeoutMs: number) {
    super(`[${providerID}] Timeout after ${timeoutMs}ms`)
  }
}

export class UnknownFailure extends Error {
  readonly tag = "UnknownFailure"
  constructor(readonly message: string) {
    super(message)
  }
}

export type ProviderError = QuotaError | ProviderUnavailableError | TimeoutExceededError | UnknownFailure

export interface SearchProvider {
  readonly id: ProviderID
  isAvailable(): Effect.Effect<boolean>
  search(query: Query, opts: SearchOptions): Effect.Effect<SearchResult, ProviderError>
}

export function provide(provider: SearchProvider): Layer.Layer<SearchEngine, never, Auth.Service | Provider.Service> {
  return Layer.effect(
    SearchEngine,
    Effect.gen(function* () {
      const auth = yield* Auth.Service
      const providerSvc = yield* Provider.Service
      return {
        search: (query, opts) =>
          Effect.gen(function* () {
            const available = yield* provider.isAvailable()
            if (!available) {
              return yield* Effect.fail(new ProviderUnavailableError(provider.id, "provider not available"))
            }

            const timeoutMs = opts.timeout ?? 25_000
            const result = yield* Effect.race(
              provider.search(query, opts),
              Effect.sleep(timeoutMs).pipe(Effect.map((_) => {
                throw new TimeoutExceededError(provider.id, timeoutMs)
              })),
            ).pipe(
              Effect.mapError((err) => {
                if (err instanceof TimeoutExceededError) return err
                if (err instanceof Error && "tag" in err) {
                  return err as ProviderError
                }
                return new UnknownFailure(err instanceof Error ? err.message : String(err))
              }),
            )

            return result
          }),
      }
    }),
  )
}

export class SearchEngine extends Context.Service<SearchEngine, {
  readonly search: (query: Query, opts?: SearchOptions) => Effect.Effect<SearchResult, ProviderError>
}>()("@zavorth/SearchEngine") {}
