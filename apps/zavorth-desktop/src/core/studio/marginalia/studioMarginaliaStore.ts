import { atom } from 'nanostores';
import { MarginaliaEngine } from './MarginaliaEngine.js';
import type {
  MarginaliaAnchor,
  MarginaliaAuthor,
  MarginaliaNote,
  MarginaliaProposal,
} from './MarginaliaTypes.js';

export type { MarginaliaAnchor, MarginaliaAuthor, MarginaliaNote, MarginaliaProposal };

export type StudioDocumentUpdater = (newHtml: string) => void;

let registeredUpdater: StudioDocumentUpdater | null = null;

export const $marginaliaNotes = atom<readonly MarginaliaNote[]>([]);
export const $activeAnchor = atom<MarginaliaAnchor | null>(null);
export const $activeMarginaliaId = atom<string | null>(null);
export const $activeDocumentHtml = atom<string | null>(null);

export function registerStudioDocumentUpdater(updater: StudioDocumentUpdater | null): void {
  registeredUpdater = updater;
}

export function addMarginaliaNote(
  anchor: MarginaliaAnchor,
  content: string,
  author: MarginaliaAuthor = 'user',
): MarginaliaNote {
  const note = MarginaliaEngine.createNote(anchor, content, author);
  $marginaliaNotes.set([note, ...$marginaliaNotes.get()]);
  $activeMarginaliaId.set(note.id);
  return note;
}

export function proposeCoauthoringChange(
  noteId: string,
  proposal: MarginaliaProposal,
): void {
  const current = $marginaliaNotes.get();
  const updated = current.map((note) => {
    if (note.id !== noteId) return note;
    return MarginaliaEngine.attachProposal(note, proposal);
  });
  $marginaliaNotes.set(updated);
}

export function applyMarginaliaProposal(
  noteId: string,
  explicitHtml?: string,
): boolean {
  const current = $marginaliaNotes.get();
  const targetNote = current.find((n) => n.id === noteId);
  if (!targetNote || !targetNote.proposal) return false;

  const docHtml = explicitHtml ?? $activeDocumentHtml.get();
  if (!docHtml) {
    const updated = current.map((n) =>
      n.id === noteId ? { ...n, status: 'applied' as const } : n,
    );
    $marginaliaNotes.set(updated);
    return true;
  }

  const result = MarginaliaEngine.applyProposalToHtml(docHtml, targetNote);
  if (result.success) {
    $activeDocumentHtml.set(result.updatedHtml);
    if (registeredUpdater) {
      registeredUpdater(result.updatedHtml);
    }
    const updated = current.map((n) =>
      n.id === noteId ? { ...n, status: 'applied' as const } : n,
    );
    $marginaliaNotes.set(updated);
    return true;
  }

  return false;
}

export function rejectMarginaliaProposal(noteId: string): void {
  const current = $marginaliaNotes.get();
  const updated = current.map((n) =>
    n.id === noteId ? { ...n, status: 'rejected' as const } : n,
  );
  $marginaliaNotes.set(updated);
}

export function resolveMarginaliaNote(noteId: string): void {
  const current = $marginaliaNotes.get();
  const updated = current.map((n) =>
    n.id === noteId ? { ...n, status: 'resolved' as const } : n,
  );
  $marginaliaNotes.set(updated);
}

export function setActiveAnchor(anchor: MarginaliaAnchor | null): void {
  $activeAnchor.set(anchor);
}

export function clearMarginalia(): void {
  $marginaliaNotes.set([]);
  $activeAnchor.set(null);
  $activeMarginaliaId.set(null);
  $activeDocumentHtml.set(null);
  registeredUpdater = null;
}
