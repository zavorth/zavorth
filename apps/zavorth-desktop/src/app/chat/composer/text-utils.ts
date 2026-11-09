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

const SCOPED_DIRECTIVE_PATTERN = new RegExp(`^(${DIRECTIVE_SCOPES.join('|')}):(.*)$`)

const DIRECTIVE_TRIGGER_PATTERN = /(?:^|[\s\uFFFC])(@)([^\s@\uFFFC]*)$/
const COMMAND_TRIGGER_PATTERN = /^(\/)((?:[a-zA-Z][\w-]*(?:\s+\S*)*)?)$/
const INLINE_SLASH_TRIGGER_PATTERN = /[\s\uFFFC](\/)([a-zA-Z][\w-]*)?$/
const EMOJI_TRIGGER_PATTERN = /(?:^|[\s\uFFFC])(:)([a-zA-Z0-9_+-]{2,})$/

const EMBEDDED_HTML_IMAGE_SRC_PATTERN = /<img\b[^>]*?\bsrc\s*=\s*["'](data:image\/[^"']+)["']/gi
const MINIMUM_SIGNIFICANT_IMAGE_BYTES = 4096

export class ClipboardImageBinaryExtractor {
  public static generateDeduplicationKey(binaryBlob: Blob): string {
    if (binaryBlob instanceof File) {
      return `file:${binaryBlob.name}:${binaryBlob.size}:${binaryBlob.type}:${binaryBlob.lastModified}`
    }
    return `blob:${binaryBlob.size}:${binaryBlob.type}`
  }

  public static extractFromDataTransfer(transferData: DataTransfer): Blob[] {
    const extractedBlobs: Blob[] = []
    const seenBlobKeys = new Set<string>()

    const appendCandidateBlob = (candidate: Blob | null) => {
      if (!candidate || candidate.size === 0) {
        return
      }

      const dedupeKey = this.generateDeduplicationKey(candidate)
      if (seenBlobKeys.has(dedupeKey)) {
        return
      }

      seenBlobKeys.add(dedupeKey)
      extractedBlobs.push(candidate)
    }

    if (transferData.items?.length) {
      for (const item of transferData.items) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          appendCandidateBlob(item.getAsFile())
        }
      }
    }

    if (extractedBlobs.length === 0 && transferData.files?.length) {
      for (let i = 0; i < transferData.files.length; i += 1) {
        const fileCandidate = transferData.files.item(i)
        if (fileCandidate && fileCandidate.type.startsWith('image/')) {
          appendCandidateBlob(fileCandidate)
        }
      }
    }

    if (extractedBlobs.length > 0) {
      return extractedBlobs
    }

    const plainText = transferData.getData('text/plain').trim()
    if (DATA_IMAGE_URL_RE.test(plainText)) {
      appendCandidateBlob(dataUrlToBlob(plainText))
      return extractedBlobs
    }

    if (!plainText) {
      const htmlPayload = transferData.getData('text/html')
      for (const match of htmlPayload.matchAll(EMBEDDED_HTML_IMAGE_SRC_PATTERN)) {
        const candidateUrl = match[1]
        if (!candidateUrl) {
          continue
        }
        const parsedBlob = dataUrlToBlob(candidateUrl)
        if (parsedBlob && parsedBlob.size >= MINIMUM_SIGNIFICANT_IMAGE_BYTES) {
          appendCandidateBlob(parsedBlob)
        }
      }
    }

    return extractedBlobs
  }
}

export const blobDedupeKey = (blob: Blob): string =>
  ClipboardImageBinaryExtractor.generateDeduplicationKey(blob)

export const extractClipboardImageBlobs = (clipboard: DataTransfer): Blob[] =>
  ClipboardImageBinaryExtractor.extractFromDataTransfer(clipboard)

export class ComposerTriggerLexer {
  public static readTextPrecedingCaret(editorElement: HTMLDivElement): string | null {
    const activeSelection = window.getSelection()
    const activeRange = activeSelection?.rangeCount ? activeSelection.getRangeAt(0) : null

    if (!activeRange?.collapsed || !editorElement.contains(activeRange.commonAncestorContainer)) {
      return null
    }

    return serializeTextBefore(editorElement, activeRange.startContainer, activeRange.startOffset)
  }

  public static parseTriggerToken(precedingText: string): TriggerState | null {
    const inlineSlashMatch = INLINE_SLASH_TRIGGER_PATTERN.exec(precedingText)
    if (inlineSlashMatch) {
      const capturedQuery = inlineSlashMatch[2] ?? ''
      return {
        inline: true,
        kind: '/',
        query: capturedQuery,
        tokenLength: 1 + capturedQuery.length,
        value: capturedQuery
      }
    }

    const commandMatch = COMMAND_TRIGGER_PATTERN.exec(precedingText)
    if (commandMatch) {
      const queryContent = commandMatch[2] ?? ''
      return {
        kind: '/',
        query: queryContent,
        tokenLength: 1 + queryContent.length,
        value: queryContent
      }
    }

    const atMentionMatch = DIRECTIVE_TRIGGER_PATTERN.exec(precedingText)
    if (atMentionMatch) {
      const queryBody = atMentionMatch[2] ?? ''
      const scopeMatch = SCOPED_DIRECTIVE_PATTERN.exec(queryBody)

      return {
        kind: '@',
        query: queryBody,
        ...(scopeMatch ? { scope: scopeMatch[1] as DirectiveScope } : {}),
        tokenLength: 1 + queryBody.length,
        value: scopeMatch ? (scopeMatch[2] ?? '') : queryBody
      }
    }

    const isReactionsActive = $reactionsEnabled.get()
    const emojiMatch = isReactionsActive ? EMOJI_TRIGGER_PATTERN.exec(precedingText) : null
    if (emojiMatch) {
      const queryBody = emojiMatch[2] ?? ''
      return {
        kind: ':',
        query: queryBody,
        tokenLength: 1 + queryBody.length,
        value: queryBody
      }
    }

    return null
  }

  public static measureOpenDirectiveScope(editorElement: HTMLDivElement): number {
    const textBefore = this.readTextPrecedingCaret(editorElement) ?? ''
    const trigger = this.parseTriggerToken(textBefore)

    const isDirectiveScopeOpen = trigger?.kind === '@' && trigger.scope && !trigger.value
    return isDirectiveScopeOpen ? trigger.tokenLength : 0
  }
}

export const textBeforeCaret = (editor: HTMLDivElement): string | null =>
  ComposerTriggerLexer.readTextPrecedingCaret(editor)

export const openDirectiveScope = (editor: HTMLDivElement): number =>
  ComposerTriggerLexer.measureOpenDirectiveScope(editor)

export const detectTrigger = (textBefore: string): TriggerState | null =>
  ComposerTriggerLexer.parseTriggerToken(textBefore)
