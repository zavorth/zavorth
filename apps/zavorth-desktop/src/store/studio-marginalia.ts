/**
 * studio-marginalia.ts
 *
 * Reactive Nanostores state for collaborative block marginalia notes
 * and coauthoring proposals in Zavorth Studio.
 * Decoupled from heavy UI components for clean testability and modularity.
 */

import { atom } from 'nanostores'
import {
  MarginaliaEngine,
  type MarginaliaAnchor,
  type MarginaliaAuthor,
  type MarginaliaNote,
  type MarginaliaProposal
} from '../domain/studio/marginalia'

export type { MarginaliaAnchor, MarginaliaAuthor, MarginaliaNote, MarginaliaProposal }

export type StudioDocumentUpdater = (newHtml: string) => void

let registeredUpdater: StudioDocumentUpdater | null = null

export const $marginaliaNotes = atom<MarginaliaNote[]>([])
export const $activeAnchor = atom<MarginaliaAnchor | null>(null)
export const $activeMarginaliaId = atom<string | null>(null)
export const $activeDocumentHtml = atom<string | null>(null)

/**
 * Registers an external document updater callback (e.g. from StudioPane).
 */
export function registerStudioDocumentUpdater(updater: StudioDocumentUpdater | null): void {
  registeredUpdater = updater
}

/**
 * Adds a new note anchored to a specific block.
 */
export function addMarginaliaNote(
  anchor: MarginaliaAnchor,
  content: string,
  author: MarginaliaAuthor = 'user'
): MarginaliaNote {
  const note = MarginaliaEngine.createNote(anchor, content, author)
  $marginaliaNotes.set([note, ...$marginaliaNotes.get()])
  $activeMarginaliaId.set(note.id)
  return note
}

/**
 * Attaches a Zavorth coauthoring proposal to an existing note.
 */
export function proposeCoauthoringChange(
  noteId: string,
  proposal: MarginaliaProposal
): void {
  const current = $marginaliaNotes.get()
  const updated = current.map(note => {
    if (note.id !== noteId) return note
    return MarginaliaEngine.attachProposal(note, proposal)
  })
  $marginaliaNotes.set(updated)
}

/**
 * Applies an accepted proposal to the document HTML.
 * Uses provided html, or $activeDocumentHtml, or notifies registered updater.
 */
export function applyMarginaliaProposal(
  noteId: string,
  explicitHtml?: string
): boolean {
  const current = $marginaliaNotes.get()
  const targetNote = current.find(n => n.id === noteId)
  if (!targetNote || !targetNote.proposal) return false

  const docHtml = explicitHtml ?? $activeDocumentHtml.get()
  if (!docHtml) {
    // If no document HTML is provided or bound, mark applied
    const updated = current.map(n =>
      n.id === noteId ? { ...n, status: 'applied' as const } : n
    )
    $marginaliaNotes.set(updated)
    return true
  }

  const result = MarginaliaEngine.applyProposalToHtml(docHtml, targetNote)
  if (result.success) {
    $activeDocumentHtml.set(result.updatedHtml)
    if (registeredUpdater) {
      registeredUpdater(result.updatedHtml)
    }
    const updated = current.map(n =>
      n.id === noteId ? { ...n, status: 'applied' as const } : n
    )
    $marginaliaNotes.set(updated)
    return true
  }

  return false
}

/**
 * Rejects a coauthoring proposal.
 */
export function rejectMarginaliaProposal(noteId: string): void {
  const current = $marginaliaNotes.get()
  const updated = current.map(n =>
    n.id === noteId ? { ...n, status: 'rejected' as const } : n
  )
  $marginaliaNotes.set(updated)
}

/**
 * Resolves a marginalia note thread.
 */
export function resolveMarginaliaNote(noteId: string): void {
  const current = $marginaliaNotes.get()
  const updated = current.map(n =>
    n.id === noteId ? { ...n, status: 'resolved' as const } : n
  )
  $marginaliaNotes.set(updated)
}

/**
 * Sets the active anchor currently hovered or selected in the canvas.
 */
export function setActiveAnchor(anchor: MarginaliaAnchor | null): void {
  $activeAnchor.set(anchor)
}

/**
 * Clears all marginalia state.
 */
export function clearMarginalia(): void {
  $marginaliaNotes.set([])
  $activeAnchor.set(null)
  $activeMarginaliaId.set(null)
  $activeDocumentHtml.set(null)
  registeredUpdater = null
}

if (typeof window !== 'undefined') {
  ;(window as any).__zavorthAddMarginaliaNote = addMarginaliaNote
  ;(window as any).__zavorthProposeCoauthoringChange = proposeCoauthoringChange
  ;(window as any).__zavorthApplyMarginaliaProposal = applyMarginaliaProposal
}
