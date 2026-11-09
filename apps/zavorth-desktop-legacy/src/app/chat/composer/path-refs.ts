import type { KeyboardEvent } from 'react'

import { quoteRefValue, REF_RE, refChipElement, replaceBeforeCaret } from './rich-editor'
import { textBeforeCaret } from './text-utils'

const UNTYPED_PATH_PATTERN = /(?<![\w@/])@((?!(?:file|folder|url|image|tool|line|terminal|session|git):)[^\s@:]*\/[^\s@:]*)/g
const TYPED_UNTYPED_PATH_TERMINAL_PATTERN = new RegExp(`${UNTYPED_PATH_PATTERN.source}$`)

export class ComposerPathReferencePromoter {
  public static transformToTypedRef(rawCandidatePath: string): string | null {
    const sanitizedPath = rawCandidatePath.replace(/\/+$/, '')
    if (!sanitizedPath) {
      return null
    }

    const targetKind = rawCandidatePath.endsWith('/') ? 'folder' : 'file'
    return `@${targetKind}:${quoteRefValue(sanitizedPath)}`
  }

  public static promoteBarePathTokens(inputText: string): string {
    if (!inputText.includes('@')) {
      return inputText
    }

    REF_RE.lastIndex = 0

    const protectedSpans = Array.from(inputText.matchAll(REF_RE)).map(spanMatch => {
      const startIndex = spanMatch.index ?? 0
      return {
        start: startIndex,
        end: startIndex + spanMatch[0].length
      }
    })

    let transformedOutput = ''
    let readPointer = 0

    for (const match of inputText.matchAll(UNTYPED_PATH_PATTERN)) {
      const matchStart = match.index ?? 0
      const matchedPathToken = match[1] || ''
      const typedDirective = this.transformToTypedRef(matchedPathToken)

      const isInsideProtectedSpan = protectedSpans.some(
        span => matchStart >= span.start && matchStart < span.end
      )

      if (!typedDirective || isInsideProtectedSpan) {
        continue
      }

      transformedOutput += `${inputText.slice(readPointer, matchStart)}${typedDirective}`
      readPointer = matchStart + match[0].length
    }

    return transformedOutput + inputText.slice(readPointer)
  }

  public static commitSpaceDelimitedPathChip(event: KeyboardEvent<HTMLDivElement>): boolean {
    if (event.key !== ' ' || event.metaKey || event.ctrlKey || event.altKey) {
      return false
    }

    const editorTarget = event.currentTarget
    if (!editorTarget.textContent?.includes('@')) {
      return false
    }

    const currentPreCaretText = textBeforeCaret(editorTarget)
    const tokenMatch = currentPreCaretText ? TYPED_UNTYPED_PATH_TERMINAL_PATTERN.exec(currentPreCaretText) : null
    const matchedSubstring = tokenMatch?.[0]
    const resolvedTypedRef = tokenMatch?.[1] ? this.transformToTypedRef(tokenMatch[1]) : null

    if (!matchedSubstring || !resolvedTypedRef) {
      return false
    }

    const parsedDirective = resolvedTypedRef.match(/^@([^:]+):(.+)$/)
    if (!parsedDirective) {
      return false
    }

    const [_, directiveKind, directiveValue] = parsedDirective
    if (!directiveKind || !directiveValue) {
      return false
    }

    const fragment = document.createDocumentFragment()
    fragment.append(refChipElement(directiveKind, directiveValue), document.createTextNode(' '))

    return replaceBeforeCaret(editorTarget, matchedSubstring.length, fragment)
  }
}

export const barePathRef = (path: string): string | null =>
  ComposerPathReferencePromoter.transformToTypedRef(path)

export const pathifyRefs = (text: string): string =>
  ComposerPathReferencePromoter.promoteBarePathTokens(text)

export const chipTypedPathOnSpace = (event: KeyboardEvent<HTMLDivElement>): boolean =>
  ComposerPathReferencePromoter.commitSpaceDelimitedPathChip(event)
