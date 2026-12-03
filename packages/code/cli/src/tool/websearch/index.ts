import z from "zod"
import { Effect } from "effect"
import { HttpClient } from "effect/unstable/http"
import * as Tool from "../tool"
import * as McpExa from "../mcp-exa"
import * as ZavorthWebsearch from "./zavorth"
import { Auth } from "@/auth"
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
  constructor(readonly providerID: ProviderID, detail: string) {
    super(`[${providerID}] Quota exhausted: ${detail}`)
  }
}

export class AllProvidersFailedError extends Error {
  readonly tag = "AllProvidersFailedError"
  constructor(readonly errors: ReadonlyArray<ProviderError>) {
    super(`All providers failed: ${errors.map((error) => error.message).join("; ")}`)
  }
}

export class UnknownFailure extends Error {
  readonly tag = "UnknownFailure"
  constructor(message: string) {
    super(message)
  }
}

export type ProviderError = ProviderUnavailableError | QuotaExceededError | UnknownFailure

export function isProviderError(value: unknown): value is ProviderError {
  return (
    value instanceof ProviderUnavailableError ||
    value instanceof QuotaExceededError ||
    value instanceof UnknownFailure
  )
}

export interface SearchProvider {
  readonly id: ProviderID
  isAvailable(): Promise<boolean>
  search(query: SearchQuery, opts?: SearchOptions): Promise<SearchResult>
}

export class ZavorthSearchProvider implements SearchProvider {
  readonly id = "zavorth-xiaomi" as const

  constructor(
    private readonly auth: Auth.Interface,
    private readonly http: HttpClient.HttpClient,
  ) {}

  async isAvailable(): Promise<boolean> {
    const authConfig = await Effect.runPromise(this.auth.get("xiaomi"))
    return authConfig !== undefined && authConfig.type === "api"
  }

  async search(query: SearchQuery, opts?: SearchOptions): Promise<SearchResult> {
    const authConfig = await Effect.runPromise(this.auth.get("xiaomi"))
    if (!authConfig || authConfig.type !== "api") {
      throw new ProviderUnavailableError(this.id, "Configure 'xiaomi' provider auth first")
    }

    const timeoutMs = opts?.timeout ?? 25_000
    const markdown =
      (await Effect.runPromise(
        ZavorthWebsearch.call(
          this.http,
          "",
          authConfig.key,
          query,
          "zavorth-v2.5",
          `${timeoutMs / 1000} seconds`,
        ),
      )) ?? ""

    if (markdown.includes("Web search quota exhausted")) {
      throw new QuotaExceededError(this.id, markdown)
    }

    const hits: SearchHit[] = []
    for (const line of markdown.split("\n")) {
      const match = line.match(/^- \[(.+?)\]\((.+?)\)/)
      if (match) {
        hits.push({ title: match[1], url: match[2] })
      }
    }

    return new SearchResult(query, hits, this.id)
  }
}

export class ExaSearchProvider implements SearchProvider {
  readonly id = "exa-mcp" as const

  constructor(private readonly http: HttpClient.HttpClient) {}

  async isAvailable(): Promise<boolean> {
    return true
  }

  async search(query: SearchQuery, opts?: SearchOptions): Promise<SearchResult> {
    const timeoutMs = opts?.timeout ?? 25_000
    const text =
      (await Effect.runPromise(
        McpExa.call(
          this.http,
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
      )) ?? ""

    const hits: SearchHit[] = []
    for (const line of text.split("\n")) {
      const match = line.match(/- ([^(]+)\s*\((.+?)\)/)
      if (match) {
        hits.push({ title: match[1].trim(), url: match[2].trim() })
      }
    }

    return new SearchResult(query, hits, this.id)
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
    for (const provider of this.providers) {
      if (await provider.isAvailable()) {
        candidates.push(provider)
      }
    }

    if (candidates.length === 0) {
      throw new ProviderUnavailableError("none", "No providers available")
    }

    const errors: ProviderError[] = []
    for (const provider of candidates) {
      try {
        return await provider.search(query, opts)
      } catch (error) {
        if (isProviderError(error)) {
          errors.push(error)
          continue
        }
        errors.push(new UnknownFailure(error instanceof Error ? error.message : String(error)))
      }
    }

    throw new AllProvidersFailedError(errors)
  }
}

const parameters = z.object({
  query: z.string().describe("Websearch query"),
  numResults: z.number().optional().describe("Result count"),
  timeout: z.number().describe("Optional timeout in seconds").optional(),
  livecrawl: z.enum(["fallback", "preferred"] as const).optional(),
  type: z.enum(["auto", "fast", "deep"] as const).optional(),
  contextMaxCharacters: z.number().optional(),
})
type Parameters = z.infer<typeof parameters>

export const WebSearchTool = Tool.define(
  "websearch",
  Effect.gen(function* () {
    const auth = yield* Auth.Service
    const http = yield* HttpClient.HttpClient
    const registry = new SearchRegistry()
      .register(new ZavorthSearchProvider(auth, http))
      .register(new ExaSearchProvider(http))

    return {
      get description() {
        return DESCRIPTION.replace("{{year}}", new Date().getFullYear().toString())
      },
      parameters,
      execute: (params: Parameters, ctx: Tool.Context) =>
        Effect.gen(function* () {
          yield* ctx.ask({
            permission: "websearch",
            patterns: [params.query],
            always: ["*"],
            metadata: { ...params },
          })

          const query: SearchQuery = params.query.trim()
          const result = yield* Effect.tryPromise({
            try: () =>
              registry.search(query, {
                limit: params.numResults,
                timeout: params.timeout ? params.timeout * 1000 : undefined,
                type: params.type,
                livecrawl: params.livecrawl,
                contextMaxCharacters: params.contextMaxCharacters,
              }),
            catch: (error) =>
              isProviderError(error)
                ? error
                : new UnknownFailure(error instanceof Error ? error.message : String(error)),
          })

          return {
            output: formatHits(result.hits) || "Web search unavailable.",
            title: `Web search: ${params.query}`,
            metadata: {
              query: params.query,
              providerID: result.providerID,
            },
          }
        }).pipe(Effect.orDie),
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
