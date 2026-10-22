import z from "zod"
import { Effect, Layer, Context } from "effect"
import { HttpClient } from "effect/unstable/http"
import * as Tool from "../tool"
import * as McpExa from "../mcp-exa"
import * as ZavorthWebsearch from "./zavorth"
import { Auth } from "@/auth"
import { Provider } from "@/provider"
import DESCRIPTION from "./websearch.txt"

export const ProviderID = z.string().min(1)
export type ProviderID = z.infer<typeof ProviderID>

export const SearchQuery = z.string().min(1)
export type SearchQuery = z.infer<typeof SearchQuery>

export const SearchOptions = z.object({
  limit: z.number().int().min(1).max(50).optional(),
  timeout: z.number().int().min(500).optional(),
  livecrawl: z.enum(["fallback", "preferred"] as const).optional(),
  type: z.enum(["auto", "fast", "deep"] as const).optional(),
  contextMaxCharacters: z.number().int().optional(),
})
export type SearchOptions = z.infer<typeof SearchOptions>

export const SearchHit = z.object({
  title: z.string(),
  url: z.string().url(),
  snippet: z.string().optional(),
})
export type SearchHit = z.infer<typeof SearchHit>

export class SearchResult {
  constructor(
    readonly query: SearchQuery,
    readonly hits: SearchHit[],
    readonly providerID: ProviderID,
  ) {}
}

export class SearchRegistryError extends Error {
  readonly tag = "SearchRegistryError"
  constructor(readonly outcome: ProviderError | AllProvidersFailedError) {
    super("alternative-is-unreachable")
  }
}

export class ProviderUnavailableError extends Error {
  readonly tag = "ProviderUnavailableError"
  constructor(readonly providerID: ProviderID, readonly reason: string) {
    super(`[${providerID}] Unavailable: ${reason}`)
  }
}

export class QuotaExceededError extends Error {
  readonly tag = "QuotaExceededError"
  constructor(readonly providerID: ProviderID, readonly message: string) {
    super(`[${providerID}] Quota exhausted: ${message}`)
  }
}

export class TimeoutError extends Error {
  readonly tag = "TimeoutError"
  constructor(readonly providerID: ProviderID, readonly timeoutMs: number) {
    super(`[${providerID}] Timeout after ${timeoutMs}ms`)
  }
}

export class AllProvidersFailedError extends Error {
  readonly tag = "AllProvidersFailedError"
  constructor(readonly errors: ReadonlyArray<ProviderError>) {
    const summary = errors.map((e) => `${e.providerID}: ${e.message}`).join("; ")
    super(`All providers failed: ${summary}`)
  }
}

export type ProviderError = ProviderUnavailableError | QuotaExceededError | TimeoutError | UnknownFailure

export class UnknownFailure extends Error {
  readonly tag = "UnknownFailure"
  constructor(readonly message: string) {
    super(message)
  }
}

export interface SearchProvider {
  readonly id: ProviderID
  isAvailable(): Effect.Effect<boolean>
  search(query: SearchQuery, opts?: SearchOptions): Effect.Effect<SearchResult, ProviderError>
}

export class ZavorthSearchProvider implements SearchProvider {
  id = "zavorth-xiaomi" as const

  isAvailable = Effect.gen(function* () {
    const auth = yield* Auth.Service
    const authConfig = yield* auth.get("xiaomi")
    return authConfig !== undefined && authConfig.type === "api"
  })

  search = (query: SearchQuery, opts?: SearchOptions) => {
    return Effect.gen(function* () {
      const auth = yield* Auth.Service
      const authConfig = yield* auth.get("xiaomi")
      if (!authConfig || authConfig.type !== "api") {
        return yield* Effect.fail(new ProviderUnavailableError(this.id, "Configure 'xiaomi' provider auth first"))
      }

      const http = yield* HttpClient.HttpClient
      const provider = yield* Provider.Service
      const timeoutMs = opts?.timeout ?? 25_000

      const result = yield* Effect.race(
        ZavorthWebsearch.call(
          http,
          provider.defaultModel().api.url,
          authConfig.key,
          query,
          "zavorth-v2.5",
          `${timeoutMs / 1000} seconds`,
        ),
        Effect.sleep(timeoutMs).pipe(Effect.map(() => {
          throw new TimeoutError(this.id, timeoutMs)
        })),
      ).pipe(
        Effect.catchIf(
          (err) => err instanceof Error && err.message.includes("quota"),
          () => Effect.fail(new QuotaExceededError(this.id, "Rate limitation reached on Xiaomi API")),
        ),
        Effect.mapError((err) => {
          if (err instanceof TimeoutError) return err
          if (err.tag) return err as ProviderError
          return new UnknownFailure(err instanceof Error ? err.message : String(err))
        }),
      )

      const markdown = typeof result === "string" ? result : ""
      if (markdown.includes("Web search quota exhausted")) {
        return yield* Effect.fail(new QuotaExceededError(this.id, markdown))
      }

      const hits: SearchHit[] = []
      for (const line of markdown.split("\n")) {
        const match = line.match(/^- \[(.+?)\]\((.+?)\)/)
        if (match) {
          hits.push({ title: match[1], url: match[2] })
        }
      }

      return new SearchResult(query, hits, this.id)
    }).pipe(Effect.orDieShallow)
  }
}

export class ExaSearchProvider implements SearchProvider {
  id = "exa-mcp" as const

  isAvailable = Effect.succeed(true)

  search = (query: SearchQuery, opts?: SearchOptions) => {
    return Effect.gen(function* () {
      const http = yield* HttpClient.HttpClient
      const timeoutMs = opts?.timeout ?? 25_000

      const result = yield* Effect.race(
        McpExa.call(
          http,
          "web_search_exa",
          McpExa.SearchArgs,
          {
            query,
            type: opts?.type || "auto",
            numResults: opts?.limit || 8,
            livecrawl: opts?.livecrawl || "fallback",
            contextMaxCharacters: opts?.contextMaxCharacters,
          },
          `${timeoutMs / 1000} seconds`,
        ),
        Effect.sleep(timeoutMs).pipe(Effect.map(() => {
          throw new TimeoutError(this.id, timeoutMs)
        })),
      ).pipe(
        Effect.mapError((err) => {
          if (err instanceof TimeoutError) return err
          if (err.tag) return err as ProviderError
          return new UnknownFailure(err instanceof Error ? err.message : String(err))
        }),
      )

      const hits: SearchHit[] = []
      const text = result || ""
      for (const line of text.split("\n")) {
        const match = line.match(/- ([^(]+)\s*\((.+?)\)/)
        if (match) {
          hits.push({ title: match[1].trim(), url: match[2].trim() })
        }
      }

      return new SearchResult(query, hits, this.id)
    }).pipe(Effect.orDieShallow)
  }
}

export class SearchRegistry {
  private providers = new Set<SearchProvider>()

  register(provider: SearchProvider): this {
    this.providers.add(provider)
    return this
  }

  async search(query: SearchQuery, opts?: SearchOptions): Promise<SearchResult> {
    const candidates: SearchProvider[] = []
    for (const p of this.providers) {
      const available = await Effect.runPromise(p.isAvailable())
      if (available) {
        candidates.push(p)
      }
    }

    if (candidates.length === 0) {
      throw new ProviderUnavailableError("none", "No providers available")
    }

    const errors: ProviderError[] = []
    for (const provider of candidates) {
      try {
        const result = await Effect.runPromise(provider.search(query, opts))
        return result
      } catch (err) {
        if (err instanceof Error && err.tag) {
          errors.push(err as ProviderError)
          continue
        }
        errors.push(new UnknownFailure(err instanceof Error ? err.message : String(err)))
      }
    }

    throw new AllProvidersFailedError(errors)
  }
}

export const SearchEngine = Context.Service<SearchEngine, {
  readonly search: (query: SearchQuery, opts?: SearchOptions) => Effect.Effect<SearchResult, ProviderError>
}>()("@zavorth/SearchEngine")

export const SearchEngineLive = Layer.effect(
  SearchEngine,
  Effect.gen(function* () {
    const registry = new SearchRegistry()
    registry.register(new ZavorthSearchProvider())
    registry.register(new ExaSearchProvider())

    return {
      search: (query, opts) =>
        Effect.tryPromise({
          try: () => registry.search(query, opts),
          catch: (err) => (err instanceof Error && err.tag) ? err as ProviderError : new UnknownFailure(err instanceof Error ? err.message : String(err)),
        }).pipe(
          Effect.flatMap((result) => Effect.succeed(result)),
        ),
    }
  }),
)

export const WebSearchTool = Tool.define(
  "websearch",
  Effect.gen(function* () {
    return {
      get description() {
        return DESCRIPTION.replace("{{year}}", new Date().getFullYear().toString())
      },
      parameters: z.object({
        query: z.string().describe("Websearch query"),
        numResults: z.number().optional().describe("Result count"),
        timeout: z.number().describe("Optional timeout in seconds").optional(),
        livecrawl: z.enum(["fallback", "preferred"] as const).optional(),
        type: z.enum(["auto", "fast", "deep"] as const).optional(),
        contextMaxCharacters: z.number().optional(),
      }),
      execute: (params, ctx) =>
        Effect.gen(function* () {
          yield* ctx.ask({
            permission: "websearch",
            patterns: [params.query],
            always: ["*"],
            metadata: { ...params },
          })

          const engine = yield* SearchEngine
          const query: SearchQuery = params.query.trim()
          const result = yield* engine.search(query, {
            limit: params.numResults,
            timeout: params.timeout ? params.timeout * 1000 : undefined,
            type: params.type,
            livecrawl: params.livecrawl,
            contextMaxCharacters: params.contextMaxCharacters,
          })

          return {
            output: formatHits(result.hits) || "Web search unavailable.",
            title: `Web search: ${params.query}`,
            metadata: {
              query: params.query,
              providerID: result.providerID,
            },
          }
        }),
    }
  }),
)

function formatHits(hits: SearchHit[]): string {
  if (hits.length === 0) return ""
  return hits.map((h) => [
    `- **${h.title}**`,
    `  ${h.url}`,
    h.snippet ? `  ${h.snippet}` : "",
  ].filter(Boolean).join("\n")).join("\n\n")
}

