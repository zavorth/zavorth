import { formatRefValue } from '@/components/assistant-ui/directive-text'
import { translateNow } from '@/i18n'
import { contextPath } from '@/lib/chat-runtime'

import type { DroppedFile } from '../hooks/use-composer-actions'

import {
  composerPlainText,
  normalizeComposerEditorDom,
  placeCaretEnd,
  refChipElement,
  RICH_INPUT_SLOT
} from './rich-editor'

export type InlineRefInput = string | { kind: string; label?: string; value: string }

export interface SessionDragPayload {
  id: string
  profile: string
  title: string
}

export const sessionLabel = ({ id, title }: SessionDragPayload) =>
  title || translateNow('sidebar.row.untitledChat', id.slice(0, 8))

export function sessionInlineRef(payload: SessionDragPayload): InlineRefInput {
  return {
    kind: 'session',
    label: sessionLabel(payload),
    value: `${payload.profile || 'default'}/${payload.id}`
  }
}

export function dragHasAttachments(transfer: DataTransfer | null, pathsMime: string) {
  if (!transfer) {
    return false
  }

  const transferTypes = Array.from(transfer.types || [])

  if (transferTypes.includes(pathsMime) || transferTypes.includes('text/uri-list')) {
    return true
  }

  if (transferTypes.includes('Files')) {
    return true
  }

  return Array.from(transfer.items || []).some(item => item.kind === 'file')
}

export function droppedFileInlineRef(candidate: DroppedFile, cwd: string | null | undefined) {
  if (candidate.url) {
    return `@url:${formatRefValue(candidate.url)}`
  }

  if (!candidate.path) {
    return null
  }

  const relativePath = contextPath(candidate.path, cwd || '')

  if (candidate.line) {
    const { line, lineEnd } = candidate
    const resolvedRange = lineEnd && lineEnd > line ? `${line}-${lineEnd}` : `${line}`
    return `@line:${formatRefValue(`${relativePath}:${resolvedRange}`)}`
  }

  const entityKind = candidate.isDirectory ? 'folder' : 'file'
  return `@${entityKind}:${formatRefValue(relativePath)}`
}

export function droppedFileInlineRefs(candidates: DroppedFile[], cwd: string | null | undefined): string[] {
  return candidates
    .map(candidate => droppedFileInlineRef(candidate, cwd))
    .filter((ref): ref is string => Boolean(ref))
}

function parseInlineRef(ref: InlineRefInput): { kind: string; label?: string; rawValue: string } | null {
  if (typeof ref !== 'string') {
    return { kind: ref.kind, label: ref.label, rawValue: ref.value }
  }

  const matchedPattern = ref.match(/^@([^:]+):(.+)$/)
  if (!matchedPattern) {
    return null
  }

  return { kind: matchedPattern[1] || 'file', rawValue: matchedPattern[2] || '' }
}

function plainTextInRange(editor: HTMLDivElement, range: Range, edge: 'after' | 'before') {
  const rangeSlice = range.cloneRange()
  rangeSlice.selectNodeContents(editor)

  if (edge === 'before') {
    rangeSlice.setEnd(range.startContainer, range.startOffset)
  } else {
    rangeSlice.setStart(range.endContainer, range.endOffset)
  }

  const syntheticContainer = document.createElement('div')
  syntheticContainer.dataset.slot = RICH_INPUT_SLOT
  syntheticContainer.appendChild(rangeSlice.cloneContents())

  return composerPlainText(syntheticContainer)
}

function buildRefFragment(
  refs: readonly { kind: string; label?: string; rawValue: string }[],
  { needsAfterSpace, needsBeforeSpace }: { needsAfterSpace: boolean; needsBeforeSpace: boolean }
) {
  const fragmentContainer = document.createDocumentFragment()

  if (needsBeforeSpace) {
    fragmentContainer.append(document.createTextNode(' '))
  }

  refs.forEach((ref, index) => {
    if (index > 0) {
      fragmentContainer.append(document.createTextNode(' '))
    }
    fragmentContainer.append(refChipElement(ref.kind, ref.rawValue, ref.label))
  })

  if (needsAfterSpace) {
    fragmentContainer.append(document.createTextNode(' '))
  }

  return fragmentContainer
}

export function insertInlineRefsIntoEditor(
  editor: HTMLDivElement,
  refs: readonly InlineRefInput[],
  { interactive = true }: { interactive?: boolean } = {}
) {
  const parsedItems = refs.map(parseInlineRef).filter((ref): ref is NonNullable<typeof ref> => ref !== null)
  const isSingleEmptyLineBreak = editor.childNodes.length === 1 && editor.firstChild?.nodeName === 'BR'

  if (!parsedItems.length) {
    return null
  }

  if (isSingleEmptyLineBreak) {
    editor.replaceChildren()
  }

  if (interactive) {
    editor.focus({ preventScroll: true })
  }

  const activeSelection = interactive ? window.getSelection() : null

  const activeRange =
    !isSingleEmptyLineBreak &&
    activeSelection?.rangeCount &&
    editor.contains(activeSelection.getRangeAt(0).commonAncestorContainer)
      ? activeSelection.getRangeAt(0)
      : null

  if (activeRange && activeSelection) {
    const precedingText = plainTextInRange(editor, activeRange, 'before')
    const trailingText = plainTextInRange(editor, activeRange, 'after')

    activeRange.insertNode(
      buildRefFragment(parsedItems, {
        needsAfterSpace: trailingText.length === 0 || !/^\s/.test(trailingText),
        needsBeforeSpace: precedingText.length > 0 && !/\s$/.test(precedingText)
      })
    )
    activeRange.collapse(false)
    activeSelection.removeAllRanges()
    activeSelection.addRange(activeRange)
  } else {
    const existingContent = composerPlainText(editor)

    editor.append(
      buildRefFragment(parsedItems, {
        needsAfterSpace: true,
        needsBeforeSpace: existingContent.length > 0 && !/\s$/.test(existingContent)
      })
    )

    if (interactive) {
      placeCaretEnd(editor)
    }
  }

  normalizeComposerEditorDom(editor)
  return composerPlainText(editor)
}
