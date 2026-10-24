/**
 * Zavorth Query Match Text Highlighter.
 * Renders accessible <mark> tags styling filtered query search terms in pickers.
 */

import type { ReactNode } from 'react'
import * as React from 'react'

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
}: HighlightMatchesProps): React.JSX.Element {
  const queryTerms = (Array.isArray(query) ? query : [query]).map(normalize).filter(Boolean)

  if (queryTerms.length === 0) {
    return <>{text}</>
  }

  const matchIntervals = foldSeparators
    ? computeMatchRanges(searchFold(text), queryTerms.map(searchFold))
    : computeMatchRanges(text.toLowerCase(), queryTerms)

  if (matchIntervals.length === 0) {
    return <>{text}</>
  }

  const fragments: ReactNode[] = []
  let textIndex = 0

  for (const [startIdx, endIdx] of matchIntervals) {
    if (startIdx > textIndex) {
      fragments.push(text.slice(textIndex, startIdx))
    }

    fragments.push(
      <mark key={startIdx} className={cn('bg-transparent font-medium text-(--ui-accent)', className)}>
        {text.slice(startIdx, endIdx)}
      </mark>
    )

    textIndex = endIdx
  }

  if (textIndex < text.length) {
    fragments.push(text.slice(textIndex))
  }

  return <>{fragments}</>
}

function computeMatchRanges(sourceLower: string, searchTerms: string[]): Array<[number, number]> {
  const discovered: Array<[number, number]> = []

  for (const term of searchTerms) {
    let matchPos = sourceLower.indexOf(term)
    while (matchPos >= 0) {
      discovered.push([matchPos, matchPos + term.length])
      matchPos = sourceLower.indexOf(term, matchPos + 1)
    }
  }

  discovered.sort((a, b) => a[0] - b[0] || a[1] - b[1])

  const consolidated: Array<[number, number]> = []
  for (const [rangeStart, rangeEnd] of discovered) {
    const previousRange = consolidated[consolidated.length - 1]
    if (previousRange && rangeStart <= previousRange[1]) {
      previousRange[1] = Math.max(previousRange[1], rangeEnd)
    } else {
      consolidated.push([rangeStart, rangeEnd])
    }
  }

  return consolidated
}
