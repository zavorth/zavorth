import { parseMarkdownIntoBlocks } from '@assistant-ui/react-streamdown'

const EXACT_CACHE_CAPACITY = 256
const textExactMatchCache = new Map<string, string[]>()

const MAX_STREAM_LINEAGES = 4
const MINIMUM_LINEAGE_BYTE_LENGTH = 2048
const streamingAppendLineages: Array<{ blocks: string[]; text: string }> = []

function trackStreamingLineage(text: string, blocks: string[]): void {
  if (text.length < MINIMUM_LINEAGE_BYTE_LENGTH) {
    return
  }

  const existingIndex = streamingAppendLineages.findIndex(entry => text.startsWith(entry.text))
  if (existingIndex !== -1) {
    streamingAppendLineages.splice(existingIndex, 1)
  }

  streamingAppendLineages.push({ blocks, text })

  if (streamingAppendLineages.length > MAX_STREAM_LINEAGES) {
    streamingAppendLineages.shift()
  }
}

function tryIncrementalBlockLex(fullText: string): string[] | null {
  const matchingLineage = streamingAppendLineages.find(
    candidate => fullText.length > candidate.text.length && fullText.startsWith(candidate.text)
  )

  if (!matchingLineage) {
    return null
  }

  let blocksToRetain = matchingLineage.blocks.length

  for (let droppedCount = 0; droppedCount < 2 && blocksToRetain > 0; droppedCount += 1) {
    while (blocksToRetain > 0 && !matchingLineage.blocks[blocksToRetain - 1].trim()) {
      blocksToRetain -= 1
    }

    if (blocksToRetain > 0) {
      blocksToRetain -= 1
    }
  }

  if (blocksToRetain === 0) {
    return null
  }

  const stablePrefixBlocks = matchingLineage.blocks.slice(0, blocksToRetain)
  let prefixCharacterLength = 0

  for (const block of stablePrefixBlocks) {
    prefixCharacterLength += block.length
  }

  if (
    prefixCharacterLength > matchingLineage.text.length ||
    !fullText.startsWith(matchingLineage.text.slice(0, prefixCharacterLength), 0)
  ) {
    return null
  }

  const remainingSuffix = fullText.slice(prefixCharacterLength)
  const freshlyLexedSuffixBlocks = parseMarkdownIntoBlocks(remainingSuffix)

  return [...stablePrefixBlocks, ...freshlyLexedSuffixBlocks]
}

export function parseMarkdownIntoBlocksCached(markdownText: string): string[] {
  const cachedHit = textExactMatchCache.get(markdownText)
  if (cachedHit) {
    textExactMatchCache.delete(markdownText)
    textExactMatchCache.set(markdownText, cachedHit)
    return cachedHit
  }

  const resolvedBlocks = tryIncrementalBlockLex(markdownText) ?? parseMarkdownIntoBlocks(markdownText)

  trackStreamingLineage(markdownText, resolvedBlocks)
  textExactMatchCache.set(markdownText, resolvedBlocks)

  if (textExactMatchCache.size > EXACT_CACHE_CAPACITY) {
    const oldestKey = textExactMatchCache.keys().next().value
    if (oldestKey !== undefined) {
      textExactMatchCache.delete(oldestKey)
    }
  }

  return resolvedBlocks
}
