import type { ReactNode } from 'react'

import { normalize, searchFold } from '@/lib/text'
import { cn } from '@/lib/utils'

export interface HighlightMatchesProps {
  className?: string
  foldSeparators?: boolean
  query: string | string[]
  text: string
}

export function HighlightMatches({
  className,
  foldSeparators = false,
  query,
  text
}: HighlightMatchesProps) {
  const queryTerms = (Array.isArray(query) ? query : [query]).map(normalize).filter(Boolean)

  if (queryTerms.length === 0) {
    return <>{text}</>
  }

  const matchIntervals = foldSeparators
    ? resolveMatchRanges(searchFold(text), queryTerms.map(searchFold))
    : resolveMatchRanges(text.toLowerCase(), queryTerms)

  if (matchIntervals.length === 0) {
    return <>{text}</>
  }

  const renderedTokens: ReactNode[] = []
  let textIndex = 0

  for (const [startOffset, endOffset] of matchIntervals) {
    if (startOffset > textIndex) {
      renderedTokens.push(text.slice(textIndex, startOffset))
    }

    renderedTokens.push(
      <mark className={cn('bg-transparent font-medium text-(--ui-accent)', className)} key={startOffset}>
        {text.slice(startOffset, endOffset)}
      </mark>
    )

    textIndex = endOffset
  }

  if (textIndex < text.length) {
    renderedTokens.push(text.slice(textIndex))
  }

  return <>{renderedTokens}</>
}

function resolveMatchRanges(haystack: string, terms: string[]): Array<[number, number]> {
  const rawIntervals: Array<[number, number]> = []

  for (const term of terms) {
    for (let index = haystack.indexOf(term); index >= 0; index = haystack.indexOf(term, index + 1)) {
      rawIntervals.push([index, index + term.length])
    }
  }

  rawIntervals.sort((a, b) => a[0] - b[0] || a[1] - b[1])

  const mergedIntervals: Array<[number, number]> = []

  for (const [start, end] of rawIntervals) {
    const previous = mergedIntervals[mergedIntervals.length - 1]

    if (previous && start <= previous[1]) {
      previous[1] = Math.max(previous[1], end)
    } else {
      mergedIntervals.push([start, end])
    }
  }

  return mergedIntervals
}
