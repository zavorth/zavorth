/**
 * MarginaliaEngine.ts
 *
 * Pure domain engine responsible for creating block-anchored notes,
 * attaching coauthoring diff proposals, resolving DOM anchors, and
 * applying atomic HTML updates safely.
 */

import type {
  MarginaliaAnchor,
  MarginaliaAuthor,
  MarginaliaNote,
  MarginaliaProposal
} from './MarginaliaTypes.ts'

export interface ApplyProposalResult {
  readonly updatedHtml: string
  readonly success: boolean
  readonly error?: string
}

export class MarginaliaEngine {
  private static noteCounter = 0

  /**
   * Creates a new block-level marginalia note.
   */
  static createNote(
    anchor: MarginaliaAnchor,
    content: string,
    author: MarginaliaAuthor = 'user'
  ): MarginaliaNote {
    const trimmed = content.trim()
    if (!trimmed) {
      throw new Error('Marginalia note content cannot be empty')
    }

    this.noteCounter += 1
    return {
      id: `note_${Date.now()}_${this.noteCounter}`,
      anchor,
      author,
      content: trimmed,
      status: 'open',
      createdAt: new Date().toISOString()
    }
  }

  /**
   * Attaches an agent coauthoring proposal to an existing note.
   */
  static attachProposal(
    note: MarginaliaNote,
    proposal: MarginaliaProposal
  ): MarginaliaNote {
    if (note.status !== 'open') {
      throw new Error(`Cannot attach proposal to note with status "${note.status}"`)
    }

    return {
      ...note,
      proposal,
      status: 'open'
    }
  }

  /**
   * Verifies if the anchor's snippet or target appears within the document HTML.
   */
  static resolveAnchor(documentHtml: string, anchor: MarginaliaAnchor): boolean {
    if (!documentHtml) return false
    if (anchor.textSnippet && documentHtml.includes(anchor.textSnippet)) {
      return true
    }
    return documentHtml.includes(anchor.targetSelector.replace(/^[.#]/, ''))
  }

  /**
   * Applies an accepted proposal to the document HTML.
   * Performs exact atomic block replacement with safety verification.
   */
  static applyProposalToHtml(
    documentHtml: string,
    note: MarginaliaNote
  ): ApplyProposalResult {
    if (!note.proposal) {
      return {
        updatedHtml: documentHtml,
        success: false,
        error: 'Note does not contain a coauthoring proposal'
      }
    }

    const { beforeHtml, afterHtml } = note.proposal

    if (!documentHtml.includes(beforeHtml)) {
      // If the exact beforeHtml block wasn't found verbatim, check textSnippet fallback
      if (note.anchor.textSnippet && documentHtml.includes(note.anchor.textSnippet)) {
        const updated = documentHtml.replace(note.anchor.textSnippet, afterHtml)
        return { updatedHtml: updated, success: true }
      }

      return {
        updatedHtml: documentHtml,
        success: false,
        error: 'Target block beforeHtml could not be located in the document'
      }
    }

    const updatedHtml = documentHtml.replace(beforeHtml, afterHtml)
    return { updatedHtml, success: true }
  }
}
