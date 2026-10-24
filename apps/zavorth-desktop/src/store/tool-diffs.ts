import { atom, computed, type ReadableAtom } from 'nanostores'

const $toolDiffs = atom<Record<string, string>>({})
const memoizedDiffSelectors = new Map<string, ReadableAtom<string>>()

export function recordToolDiff(toolCallId: string, diffContent: string): void {
  if (!toolCallId || !diffContent) {
    return
  }

  const currentDiffs = $toolDiffs.get()

  if (currentDiffs[toolCallId] === diffContent) {
    return
  }

  $toolDiffs.set({ ...currentDiffs, [toolCallId]: diffContent })
}

export function getToolDiff(toolCallId: string): string {
  return toolCallId ? $toolDiffs.get()[toolCallId] || '' : ''
}

export function $toolInlineDiff(toolCallId: string): ReadableAtom<string> {
  let cachedAtom = memoizedDiffSelectors.get(toolCallId)

  if (!cachedAtom) {
    cachedAtom = computed($toolDiffs, diffs => (toolCallId ? diffs[toolCallId] || '' : ''))
    memoizedDiffSelectors.set(toolCallId, cachedAtom)
  }

  return cachedAtom
}
