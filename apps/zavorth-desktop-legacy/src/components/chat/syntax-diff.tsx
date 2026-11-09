'use client'

import type { ReactNode, ReactElement } from 'react'
import { useMemo } from 'react'
import { useShikiHighlighter } from 'react-shiki'
import { DiffBody, type DiffLine, diffLineTransformer } from '@/components/chat/diff-lines'
import { SHIKI_THEME } from '@/components/chat/shiki-highlighter'

export interface SyntaxDiffProps {
  language: string
  lines: DiffLine[]
}

export default function SyntaxDiff({ language, lines }: SyntaxDiffProps): ReactElement {
  const codeContent = useMemo(() => lines.map(line => line.text).join('\n'), [lines])
  const customTransformers = useMemo(
    () => [diffLineTransformer(lines.map(line => line.kind))],
    [lines]
  )

  const highlightedMarkup = useShikiHighlighter(codeContent, language, SHIKI_THEME, {
    defaultColor: 'light-dark()',
    transformers: customTransformers
  })

  return (highlightedMarkup as ReactNode as ReactElement) ?? <DiffBody lines={lines} />
}
