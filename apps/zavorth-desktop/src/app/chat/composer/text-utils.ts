import { DATA_IMAGE_URL_RE, dataUrlToBlob } from '@/lib/embedded-images'
import { $reactionsEnabled } from '@/store/reactions-enabled'

import { serializeTextBefore } from './rich-editor'

export interface TriggerState {
  inline?: boolean
  kind: '@' | '/' | ':'
  query: string
  scope?: DirectiveScope
  tokenLength: number
  value: string
}

export const DIRECTIVE_SCOPES = ['file', 'folder', 'url', 'image', 'tool', 'git'] as const

export type DirectiveScope = (typeof DIRECTIVE_SCOPES)[number]

const AT_SCOPE_RE = new RegExp(`^(${DIRECTIVE_SCOPES.join('|')}):(.*)$`)

const AT_TRIGGER_RE = /(?:^|[\s\uFFFC])(@)([^\s@\uFFFC]*)$/
const SLASH_COMMAND_TRIGGER_RE = /^(\/)((?:[a-zA-Z][\w-]*(?:\s+\S*)*)?)$/
const SLASH_INLINE_TRIGGER_RE = /[\s\uFFFC](\/)([a-zA-Z][\w-]*)?$/
const EMOJI_TRIGGER_RE = /(?:^|[\s\uFFFC])(:)([a-zA-Z0-9_+-]{2,})$/

const INLINE_IMAGE_SRC_RE = /<img\b[^>]*?\bsrc\s*=\s*["'](data:image\/[^"']+)["']/gi
const MIN_INLINE_IMAGE_BYTES = 4096

export function blobDedupeKey(blob: Blob): string {
  if (blob instanceof File) {
    return `file:${blob.name}:${blob.size}:${blob.type}:${blob.lastModified}`
  }

  return `blob:${blob.size}:${blob.type}`
}

export function extractClipboardImageBlobs(clipboard: DataTransfer): Blob[] {
  const extractedBlobs: Blob[] = []
  const recordedKeys = new Set<string>()

  const registerBlob = (targetBlob: Blob | null) => {
    if (!targetBlob || targetBlob.size === 0) {
      return
    }

    const uniqueKey = blobDedupeKey(targetBlob)
    if (recordedKeys.has(uniqueKey)) {
      return
    }

    recordedKeys.add(uniqueKey)
    extractedBlobs.push(targetBlob)
  }

  if (clipboard.items?.length) {
    for (const item of clipboard.items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        registerBlob(item.getAsFile())
      }
    }
  }

  if (extractedBlobs.length === 0 && clipboard.files?.length) {
    for (let i = 0; i < clipboard.files.length; i += 1) {
      const fileCandidate = clipboard.files.item(i)
      if (fileCandidate && fileCandidate.type.startsWith('image/')) {
        registerBlob(fileCandidate)
      }
    }
  }

  if (extractedBlobs.length > 0) {
    return extractedBlobs
  }

  const plainText = clipboard.getData('text/plain').trim()
  if (DATA_IMAGE_URL_RE.test(plainText)) {
    registerBlob(dataUrlToBlob(plainText))
    return extractedBlobs
  }

  if (!plainText) {
    for (const match of clipboard.getData('text/html').matchAll(INLINE_IMAGE_SRC_RE)) {
      const extractedBlob = dataUrlToBlob(match[1])
      if (extractedBlob && extractedBlob.size >= MIN_INLINE_IMAGE_BYTES) {
        registerBlob(extractedBlob)
      }
    }
  }

  return extractedBlobs
}

export function textBeforeCaret(editor: HTMLDivElement): string | null {
  const activeSelection = window.getSelection()
  const activeRange = activeSelection?.rangeCount ? activeSelection.getRangeAt(0) : null

  if (!activeRange?.collapsed || !editor.contains(activeRange.commonAncestorContainer)) {
    return null
  }

  return serializeTextBefore(editor, activeRange.startContainer, activeRange.startOffset)
}

export function openDirectiveScope(editor: HTMLDivElement): number {
  const identifiedTrigger = detectTrigger(textBeforeCaret(editor) ?? '')
  return identifiedTrigger?.kind === '@' && identifiedTrigger.scope && !identifiedTrigger.value
    ? identifiedTrigger.tokenLength
    : 0
}

export function detectTrigger(textBefore: string): TriggerState | null {
  const inlineSlashMatch = SLASH_INLINE_TRIGGER_RE.exec(textBefore)
  if (inlineSlashMatch) {
    const rawQuery = inlineSlashMatch[2] ?? ''
    return { inline: true, kind: '/', query: rawQuery, tokenLength: 1 + rawQuery.length, value: rawQuery }
  }

  const rootCommandMatch = SLASH_COMMAND_TRIGGER_RE.exec(textBefore)
  if (rootCommandMatch) {
    return {
      kind: '/',
      query: rootCommandMatch[2],
      tokenLength: 1 + rootCommandMatch[2].length,
      value: rootCommandMatch[2]
    }
  }

  const atMentionMatch = AT_TRIGGER_RE.exec(textBefore)
  if (atMentionMatch) {
    const queryPayload = atMentionMatch[2]
    const parsedScope = AT_SCOPE_RE.exec(queryPayload)

    return {
      kind: '@',
      query: queryPayload,
      ...(parsedScope ? { scope: parsedScope[1] as DirectiveScope } : {}),
      tokenLength: 1 + queryPayload.length,
      value: parsedScope ? (parsedScope[2] ?? '') : queryPayload
    }
  }

  const emojiMatch = $reactionsEnabled.get() ? EMOJI_TRIGGER_RE.exec(textBefore) : null
  if (emojiMatch) {
    return {
      kind: ':',
      query: emojiMatch[2],
      tokenLength: 1 + emojiMatch[2].length,
      value: emojiMatch[2]
    }
  }

  return null
}
