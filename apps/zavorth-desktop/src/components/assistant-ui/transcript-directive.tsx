import type { FC, ReactNode } from 'react'
import { useMemo } from 'react'

import { type Contribution, useContributions } from '@/contrib'
import { ContribBoundary, ContribRender } from '@/contrib/react/boundary'
import { isOnboardingEnabled } from '@/lib/onboarding-enabled'
import {
  type ParsedTranscriptDirective,
  parseTranscriptDirective,
  segmentTranscriptDirectives,
  TRANSCRIPT_DIRECTIVE_AREA,
  type TranscriptDirectiveContribution,
  type TranscriptParagraphSegment
} from '@/lib/transcript-directives'

const onboardingEnabled = isOnboardingEnabled()

export function paragraphPlainText(children: ReactNode): string | null {
  if (typeof children === 'string') {
    return children
  }

  if (Array.isArray(children) && children.length > 0 && children.every(child => typeof child === 'string')) {
    return children.join('')
  }

  return null
}

function resolveClaimFor(contributions: readonly Contribution[], name: string) {
  return contributions.find(c => (c.data as TranscriptDirectiveContribution | undefined)?.name === name)
}

const DirectiveEntry: FC<{
  contribution: Contribution
  parsed: ParsedTranscriptDirective
  streaming: boolean
}> = ({ contribution, parsed, streaming }) => {
  const render = (contribution.data as TranscriptDirectiveContribution).render

  const Leaf = useMemo(
    () =>
      function DirectiveLeafHost({ streaming: live }: { streaming: boolean }) {
        return <>{render({ attrs: parsed.attrs, source: parsed.source, streaming: live })}</>
      },
    [render, parsed]
  )

  return (
    <ContribBoundary id={contribution.id} variant="chip">
      <Leaf streaming={streaming} />
    </ContribBoundary>
  )
}

export const TranscriptDirectiveLeaf: FC<{ text: string; streaming?: boolean }> = ({ text, streaming }) => {
  const contributions = useContributions(TRANSCRIPT_DIRECTIVE_AREA)

  const segments = useMemo<TranscriptParagraphSegment[] | null>(() => {
    if (onboardingEnabled) {
      return segmentTranscriptDirectives(text)
    }

    const parsed = parseTranscriptDirective(text)
    return parsed ? [{ kind: 'directive', directive: parsed }] : null
  }, [text])

  const entries = useMemo(
    () =>
      (segments ?? []).flatMap(segment => {
        if (segment.kind !== 'directive') {
          return []
        }

        const match = resolveClaimFor(contributions, segment.directive.name)
        return match ? [{ key: `${match.id}:${segment.directive.source}`, match, parsed: segment.directive }] : []
      }),
    [contributions, segments]
  )

  const match = entries[0]?.match
  const parsed = entries[0]?.parsed
  const render = (match?.data as TranscriptDirectiveContribution | undefined)?.render

  const renderLeaf = useMemo(
    () =>
      render && parsed
        ? () => render({ attrs: parsed.attrs, source: parsed.source, streaming: streaming ?? false })
        : null,
    [render, parsed, streaming]
  )

  if (!onboardingEnabled) {
    if (!match || !renderLeaf) {
      return null
    }

    return (
      <ContribBoundary id={match.id} variant="chip">
        <ContribRender render={renderLeaf} />
      </ContribBoundary>
    )
  }

  if (entries.length === 0) {
    return null
  }

  return (
    <>
      {entries.map(entry => (
        <DirectiveEntry
          contribution={entry.match}
          key={entry.key}
          parsed={entry.parsed}
          streaming={streaming ?? false}
        />
      ))}
    </>
  )
}

export type ResolvedParagraphSegment = { kind: 'prose'; text: string } | { kind: 'directive'; source: string }

export function useResolvedParagraph(text: string | null): ResolvedParagraphSegment[] | null {
  const contributions = useContributions(TRANSCRIPT_DIRECTIVE_AREA)

  return useMemo(() => {
    if (!onboardingEnabled) {
      const parsed = text === null ? null : parseTranscriptDirective(text)
      return parsed && resolveClaimFor(contributions, parsed.name) ? [{ kind: 'directive', source: parsed.source }] : null
    }

    const segments = text === null ? null : segmentTranscriptDirectives(text)
    if (!segments) {
      return null
    }

    const out: ResolvedParagraphSegment[] = []
    let claimed = false

    for (const segment of segments) {
      const isCard = segment.kind === 'directive' && resolveClaimFor(contributions, segment.directive.name) !== undefined

      if (isCard) {
        claimed = true
        out.push({ kind: 'directive', source: segment.directive.source })
        continue
      }

      const raw = segment.kind === 'prose' ? segment.text : segment.directive.source
      const previous = out.at(-1)

      if (previous?.kind === 'prose') {
        previous.text += raw
      } else {
        out.push({ kind: 'prose', text: raw })
      }
    }

    if (!claimed) {
      return null
    }

    return out.filter(segment => segment.kind === 'directive' || segment.text.trim() !== '')
  }, [contributions, text])
}
