import type { ReactNode } from 'react'

export const TRANSCRIPT_DIRECTIVE_AREA = 'transcript.directives'

export interface TranscriptDirectiveProps {
  attrs: Readonly<Record<string, string>>
  source: string
  streaming: boolean
}

export interface TranscriptDirectiveContribution {
  name: string
  render: (props: TranscriptDirectiveProps) => ReactNode
}

export interface ParsedTranscriptDirective {
  name: string
  attrs: Record<string, string>
  source: string
}

export type TranscriptParagraphSegment =
  | { kind: 'prose'; text: string }
  | { kind: 'directive'; directive: ParsedTranscriptDirective }

const FULL_LINE_DIRECTIVE_PATTERN = /^::([a-z][a-z0-9-]{0,63})(?:\{([^{}]{0,1024})\})?$/
const INLINE_DIRECTIVE_SCAN_PATTERN = /(?<=^|\s)::([a-z][a-z0-9-]{0,63})(?:\{([^{}]{0,1024})\})?/g
const ATTRIBUTE_PAIR_PATTERN = /([a-z][\w-]{0,63})=(?:"([^"]*)"|'([^']*)')/gi

export function parseTranscriptDirective(text: string): ParsedTranscriptDirective | null {
  const trimmed = text.trim()

  if (!trimmed.startsWith('::') || trimmed.length > 1200 || trimmed.includes('\n')) {
    return null
  }

  const match = FULL_LINE_DIRECTIVE_PATTERN.exec(trimmed)
  if (!match) {
    return null
  }

  const attributes: Record<string, string> = {}

  if (match[2]) {
    for (const pair of match[2].matchAll(ATTRIBUTE_PAIR_PATTERN)) {
      attributes[pair[1].toLowerCase()] = pair[2] ?? pair[3] ?? ''
    }
  }

  return { attrs: attributes, name: match[1], source: trimmed }
}

function extractDirectiveAttributes(attributeBody: string | undefined): Record<string, string> {
  const result: Record<string, string> = {}

  for (const pair of (attributeBody ?? '').matchAll(ATTRIBUTE_PAIR_PATTERN)) {
    result[pair[1].toLowerCase()] = pair[2] ?? pair[3] ?? ''
  }

  return result
}

export function isDirectiveInProgress(text: string): boolean {
  const leading = text.trimStart()
  return leading === ':' || leading.startsWith('::')
}

export function segmentTranscriptDirectives(paragraphText: string): TranscriptParagraphSegment[] | null {
  if (!paragraphText.includes('::') || paragraphText.length > 4800) {
    return null
  }

  const segments: TranscriptParagraphSegment[] = []
  let readIndex = 0

  INLINE_DIRECTIVE_SCAN_PATTERN.lastIndex = 0

  for (const match of paragraphText.matchAll(INLINE_DIRECTIVE_SCAN_PATTERN)) {
    const startIdx = match.index ?? 0

    if (match[2] === undefined && paragraphText[startIdx + match[0].length] === '{') {
      continue
    }

    if (startIdx > readIndex) {
      segments.push({ kind: 'prose', text: paragraphText.slice(readIndex, startIdx) })
    }

    segments.push({
      directive: {
        attrs: extractDirectiveAttributes(match[2]),
        name: match[1],
        source: match[0]
      },
      kind: 'directive'
    })

    readIndex = startIdx + match[0].length
  }

  if (segments.length === 0) {
    return null
  }

  if (readIndex < paragraphText.length) {
    segments.push({ kind: 'prose', text: paragraphText.slice(readIndex) })
  }

  return segments
}
