import type { KeyboardEvent } from 'react'

import { quoteRefValue, REF_RE, refChipElement, replaceBeforeCaret } from './rich-editor'
import { textBeforeCaret } from './text-utils'

const BARE_PATH_RE = /(?<![\w@/])@((?!(?:file|folder|url|image|tool|line|terminal|session|git):)[^\s@:]*\/[^\s@:]*)/g
const TYPED_BARE_PATH_RE = new RegExp(`${BARE_PATH_RE.source}$`)

export function barePathRef(path: string) {
  const normalizedPath = path.replace(/\/+$/, '')
  return normalizedPath ? `@${path.endsWith('/') ? 'folder' : 'file'}:${quoteRefValue(normalizedPath)}` : null
}

export function pathifyRefs(text: string) {
  if (!text.includes('@')) {
    return text
  }

  REF_RE.lastIndex = 0

  const fencedDirectives = Array.from(text.matchAll(REF_RE)).map(match => {
    const startOffset = match.index ?? 0
    return { end: startOffset + match[0].length, start: startOffset }
  })

  let formattedOutput = ''
  let textCursor = 0

  for (const match of text.matchAll(BARE_PATH_RE)) {
    const startOffset = match.index ?? 0
    const resolvedPathDirective = barePathRef(match[1] || '')

    if (!resolvedPathDirective || fencedDirectives.some(span => startOffset >= span.start && startOffset < span.end)) {
      continue
    }

    formattedOutput += `${text.slice(textCursor, startOffset)}${resolvedPathDirective}`
    textCursor = startOffset + match[0].length
  }

  return formattedOutput + text.slice(textCursor)
}

export function chipTypedPathOnSpace(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== ' ' || event.metaKey || event.ctrlKey || event.altKey) {
    return false
  }

  const editorInstance = event.currentTarget

  if (!editorInstance.textContent?.includes('@')) {
    return false
  }

  const precedingText = textBeforeCaret(editorInstance)
  const matchedToken = precedingText ? TYPED_BARE_PATH_RE.exec(precedingText) : null
  const fullTokenString = matchedToken?.[0]
  const targetDirective = matchedToken?.[1] ? barePathRef(matchedToken[1]) : null

  if (!fullTokenString || !targetDirective) {
    return false
  }

  const directiveComponents = targetDirective.match(/^@([^:]+):(.+)$/)
  if (!directiveComponents) {
    return false
  }

  const replacementFragment = document.createDocumentFragment()
  replacementFragment.append(
    refChipElement(directiveComponents[1], directiveComponents[2]),
    document.createTextNode(' ')
  )

  replaceBeforeCaret(editorInstance, fullTokenString.length, replacementFragment)
  event.preventDefault()
  return true
}
