import { describe, it, expect, beforeEach } from "vitest"

// In-memory SearchRegistry for hermetic unit tests.
// No project imports allowed - only inline interfaces.
interface SearchProvider {
  readonly id: string
  isAvailable(): Promise<boolean>
  search(query: string): Promise<SearchResult>
}

class SearchRegistry {
  private providers = new Set<SearchProvider>()

  register(provider: SearchProvider): this {
    this.providers.add(provider)
    return this
  }

  async search(query: string): Promise<SearchResult> {
    const candidates: SearchProvider[] = []
    for (const p of this.providers) {
      const available = await p.isAvailable()
      if (available) candidates.push(p)
    }

    if (candidates.length === 0) {
      throw new Error("No providers available")
    }

    const errors: Array<Error> = []
    for (const provider of candidates) {
      try {
        return await provider.search(query)
      } catch (err) {
        errors.push(err as Error)
      }
    }

    throw new Error("All providers failed")
  }
}

class SearchResult {
  constructor(
    readonly query: string,
    readonly hits: unknown[],
    readonly providerID: string,
  ) {}
}

describe("SearchRegistry", () => {
  let registry: SearchRegistry

  beforeEach(() => {
    registry = new SearchRegistry()
  })

  it("returns result from the first available provider", async () => {
    const successProvider: SearchProvider = {
      id: "provider-success",
      isAvailable: () => Promise.resolve(true),
      search: () => Promise.resolve(new SearchResult("test", [], "provider-success")),
    }

    registry.register(successProvider)
    const result = await registry.search("test")
    expect(result.providerID).toBe("provider-success")
  })

  it("falls back to secondary provider when primary throws error", async () => {
    const primary: SearchProvider = {
      id: "primary",
      isAvailable: () => Promise.resolve(true),
      search: () => Promise.reject(new Error("quota")),
    }
    const secondary: SearchProvider = {
      id: "secondary",
      isAvailable: () => Promise.resolve(true),
      search: () => Promise.resolve(new SearchResult("test", [], "secondary")),
    }

    registry.register(primary)
    registry.register(secondary)
    const result = await registry.search("test")
    expect(result.providerID).toBe("secondary")
  })

  it("throws error when all providers fail", async () => {
    const first: SearchProvider = {
      id: "p1",
      isAvailable: () => Promise.resolve(true),
      search: () => Promise.reject(new Error("p1 failed")),
    }
    const second: SearchProvider = {
      id: "p2",
      isAvailable: () => Promise.resolve(true),
      search: () => Promise.reject(new Error("p2 failed")),
    }

    registry.register(first)
    registry.register(second)
    await expect(registry.search("test")).rejects.toThrow("All providers failed")
  })

  it("skips unavailable providers before running search", async () => {
    const availableOnly: SearchProvider = {
      id: "available-only",
      isAvailable: () => Promise.resolve(true),
      search: () => Promise.resolve(new SearchResult("test", [], "available-only")),
    }
    const unavailable: SearchProvider = {
      id: "unavailable-provider",
      isAvailable: () => Promise.resolve(false),
      search: () => {
        throw new Error("Should not be called")
      },
    }
    registry.register(unavailable)
    registry.register(availableOnly)

    const result = await registry.search("test")
    expect(result.providerID).toBe("available-only")
  })
})
