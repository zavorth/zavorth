import { useCallback } from 'react'
import {
  type CompletionEntry,
  type CompletionPayload,
  useLiveCompletionAdapter
} from './use-live-completion-adapter'

export interface EmojiEntry {
  readonly emoji: string
  readonly code: string
  readonly haystack: readonly string[]
}

export class EmojiCompletionIndexService {
  private static cachedEntriesPromise: Promise<EmojiEntry[]> | null = null
  private static hasCompletedInitialHydration = false

  public static isIndexLoaded(): boolean {
    return this.hasCompletedInitialHydration
  }

  public static async fetchCatalog(): Promise<EmojiEntry[]> {
    const [characterDataResponse, shortcodesResponse] = await Promise.all([
      fetch('./emojibase/en/data.json'),
      fetch('./emojibase/en/shortcodes/emojibase.json')
    ])

    const rawData: { emoji: string; hexcode: string; label: string; tags?: string[] }[] =
      await characterDataResponse.json()
    const rawShortcodes: Record<string, string | string[]> = await shortcodesResponse.json()

    const catalog: EmojiEntry[] = []

    for (const item of rawData) {
      const codeRecord = rawShortcodes[item.hexcode]
      if (!codeRecord) {
        continue
      }

      const shortcodesList = Array.isArray(codeRecord) ? codeRecord : [codeRecord]
      catalog.push({
        emoji: item.emoji,
        code: shortcodesList[0],
        haystack: [...shortcodesList, ...(item.tags ?? []), item.label.toLowerCase()]
      })
    }

    this.hasCompletedInitialHydration = true
    return catalog
  }

  public static async search(searchQuery: string, maxResults = 8): Promise<EmojiEntry[]> {
    const indexCatalog = await (this.cachedEntriesPromise ??= this.fetchCatalog())
    const normalizedQuery = searchQuery.toLowerCase()

    const exactPrefixMatches: EmojiEntry[] = []
    const substringMatches: EmojiEntry[] = []

    for (const entry of indexCatalog) {
      if (entry.code.startsWith(normalizedQuery) || entry.haystack.some(h => h.startsWith(normalizedQuery))) {
        exactPrefixMatches.push(entry)
      } else if (entry.haystack.some(h => h.includes(normalizedQuery))) {
        substringMatches.push(entry)
      }

      if (exactPrefixMatches.length >= maxResults) {
        break
      }
    }

    return [...exactPrefixMatches, ...substringMatches].slice(0, maxResults)
  }
}

export function useEmojiCompletions() {
  const fetcher = useCallback(async (query: string): Promise<CompletionPayload> => {
    const matchedEmojis = await EmojiCompletionIndexService.search(query)

    return {
      query,
      items: matchedEmojis.map(entry => ({
        text: entry.emoji,
        display: `${entry.emoji}  :${entry.code}:`,
        meta: ''
      }))
    }
  }, [])

  const toItem = useCallback(
    (entry: CompletionEntry, index: number) => ({
      id: `${entry.text}|${index}`,
      type: 'emoji',
      label: typeof entry.display === 'string' ? entry.display : entry.text,
      metadata: {
        display: typeof entry.display === 'string' ? entry.display : entry.text,
        rawText: entry.text,
        meta: '',
        group: '',
        action: ''
      }
    }),
    []
  )

  return useLiveCompletionAdapter({
    enabled: true,
    fetcher,
    isCached: () => EmojiCompletionIndexService.isIndexLoaded(),
    toItem
  })
}
