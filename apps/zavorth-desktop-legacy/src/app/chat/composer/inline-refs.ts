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

export class InlineReferencePresentationService {
  public static computeSessionLabel({ id, title }: SessionDragPayload): string {
    return title || translateNow('sidebar.row.untitledChat', id.slice(0, 8))
  }

  public static buildSessionReference(payload: SessionDragPayload): InlineRefInput {
    const profileScope = payload.profile || 'default'
    return {
      kind: 'session',
      label: this.computeSessionLabel(payload),
      value: `${profileScope}/${payload.id}`
    }
  }

  public static parseReferenceInput(ref: InlineRefInput): { kind: string; label?: string; rawValue: string } | null {
    if (typeof ref !== 'string') {
      return { kind: ref.kind, label: ref.label, rawValue: ref.value }
    }

    const directiveMatch = ref.match(/^@([^:]+):(.+)$/)
    if (!directiveMatch) {
      return null
    }

    return {
      kind: directiveMatch[1] || 'file',
      rawValue: directiveMatch[2] || ''
    }
  }
}

export const sessionLabel = (payload: SessionDragPayload): string =>
  InlineReferencePresentationService.computeSessionLabel(payload)

export const sessionInlineRef = (payload: SessionDragPayload): InlineRefInput =>
  InlineReferencePresentationService.buildSessionReference(payload)

export class DropPayloadValidationService {
  public static hasAttachablePayload(transfer: DataTransfer | null, pathsMime: string): boolean {
    if (!transfer) {
      return false
    }

    const availableMimeTypes = Array.from(transfer.types || [])
    if (availableMimeTypes.includes(pathsMime) || availableMimeTypes.includes('text/uri-list')) {
      return true
    }

    if (availableMimeTypes.includes('Files')) {
      return true
    }

    return Array.from(transfer.items || []).some(entry => entry.kind === 'file')
  }

  public static resolveFileCandidateReference(
    candidate: DroppedFile,
    workingDirectory: string | null | undefined
  ): string | null {
    if (candidate.url) {
      return `@url:${formatRefValue(candidate.url)}`
    }

    if (!candidate.path) {
      return null
    }

    const relativeWorkspacePath = contextPath(candidate.path, workingDirectory || '')

    if (candidate.line) {
      const { line, lineEnd } = candidate
      const targetRange = lineEnd && lineEnd > line ? `${line}-${lineEnd}` : `${line}`
      return `@line:${formatRefValue(`${relativeWorkspacePath}:${targetRange}`)}`
    }

    const refKind = candidate.isDirectory ? 'folder' : 'file'
    return `@${refKind}:${formatRefValue(relativeWorkspacePath)}`
  }

  public static resolveMultipleFileReferences(
    candidates: DroppedFile[],
    workingDirectory: string | null | undefined
  ): string[] {
    return candidates
      .map(candidate => this.resolveFileCandidateReference(candidate, workingDirectory))
      .filter((ref): ref is string => Boolean(ref))
  }
}

export const dragHasAttachments = (transfer: DataTransfer | null, pathsMime: string): boolean =>
  DropPayloadValidationService.hasAttachablePayload(transfer, pathsMime)

export const droppedFileInlineRef = (candidate: DroppedFile, cwd: string | null | undefined): string | null =>
  DropPayloadValidationService.resolveFileCandidateReference(candidate, cwd)

export const droppedFileInlineRefs = (candidates: DroppedFile[], cwd: string | null | undefined): string[] =>
  DropPayloadValidationService.resolveMultipleFileReferences(candidates, cwd)

class ComposerDomRangeScanner {
  public static extractSurroundingText(
    editor: HTMLDivElement,
    activeRange: Range,
    direction: 'after' | 'before'
  ): string {
    const clonedRange = activeRange.cloneRange()
    clonedRange.selectNodeContents(editor)

    if (direction === 'before') {
      clonedRange.setEnd(activeRange.startContainer, activeRange.startOffset)
    } else {
      clonedRange.setStart(activeRange.endContainer, activeRange.endOffset)
    }

    const container = document.createElement('div')
    container.dataset.slot = RICH_INPUT_SLOT
    container.appendChild(clonedRange.cloneContents())

    return composerPlainText(container)
  }

  public static createReferenceNodesFragment(
    references: readonly { kind: string; label?: string; rawValue: string }[],
    spacing: { needsAfterSpace: boolean; needsBeforeSpace: boolean }
  ): DocumentFragment {
    const fragment = document.createDocumentFragment()

    if (spacing.needsBeforeSpace) {
      fragment.append(document.createTextNode(' '))
    }

    references.forEach((refDescriptor, idx) => {
      if (idx > 0) {
        fragment.append(document.createTextNode(' '))
      }
      fragment.append(refChipElement(refDescriptor.kind, refDescriptor.rawValue, refDescriptor.label))
    })

    if (spacing.needsAfterSpace) {
      fragment.append(document.createTextNode(' '))
    }

    return fragment
  }
}

export class ComposerInlineRefCoordinator {
  public static insertReferences(
    editorElement: HTMLDivElement,
    referenceInputs: readonly InlineRefInput[],
    options: { interactive?: boolean } = {}
  ): string | null {
    const { interactive = true } = options
    const parsedReferences = referenceInputs
      .map(ref => InlineReferencePresentationService.parseReferenceInput(ref))
      .filter((ref): ref is NonNullable<typeof ref> => ref !== null)

    const isOnlyBreakSentinel =
      editorElement.childNodes.length === 1 && editorElement.firstChild?.nodeName === 'BR'

    if (!parsedReferences.length) {
      return null
    }

    if (isOnlyBreakSentinel) {
      editorElement.replaceChildren()
    }

    if (interactive) {
      editorElement.focus({ preventScroll: true })
    }

    const currentSelection = interactive ? window.getSelection() : null
    const validRange =
      !isOnlyBreakSentinel &&
      currentSelection?.rangeCount &&
      editorElement.contains(currentSelection.getRangeAt(0).commonAncestorContainer)
        ? currentSelection.getRangeAt(0)
        : null

    if (validRange && currentSelection) {
      const textBefore = ComposerDomRangeScanner.extractSurroundingText(editorElement, validRange, 'before')
      const textAfter = ComposerDomRangeScanner.extractSurroundingText(editorElement, validRange, 'after')

      const nodeFragment = ComposerDomRangeScanner.createReferenceNodesFragment(parsedReferences, {
        needsAfterSpace: textAfter.length === 0 || !/^\s/.test(textAfter),
        needsBeforeSpace: textBefore.length > 0 && !/\s$/.test(textBefore)
      })

      validRange.insertNode(nodeFragment)
      validRange.collapse(false)
      currentSelection.removeAllRanges()
      currentSelection.addRange(validRange)
    } else {
      const fullText = composerPlainText(editorElement)
      const nodeFragment = ComposerDomRangeScanner.createReferenceNodesFragment(parsedReferences, {
        needsAfterSpace: true,
        needsBeforeSpace: fullText.length > 0 && !/\s$/.test(fullText)
      })

      editorElement.append(nodeFragment)

      if (interactive) {
        placeCaretEnd(editorElement)
      }
    }

    normalizeComposerEditorDom(editorElement)
    return composerPlainText(editorElement)
  }
}

export const insertInlineRefsIntoEditor = (
  editor: HTMLDivElement,
  refs: readonly InlineRefInput[],
  options: { interactive?: boolean } = {}
): string | null => ComposerInlineRefCoordinator.insertReferences(editor, refs, options)
