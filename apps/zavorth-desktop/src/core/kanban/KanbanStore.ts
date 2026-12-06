import { atom } from 'nanostores';

export type KanbanColumnId = 'todo' | 'in_progress' | 'done';

export interface KanbanCard {
  readonly id: string;
  readonly title: string;
  readonly column: KanbanColumnId;
  readonly sessionId: string | null;
  readonly botName: string | null;
  readonly createdAtIso: string;
}

const STORAGE_KEY = 'zavorth.kanban.cards';

function loadCards(): readonly KanbanCard[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as KanbanCard[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCards(cards: readonly KanbanCard[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cards));
  } catch {
    // Ignore storage quota errors
  }
}

export const $kanbanCards = atom<readonly KanbanCard[]>(loadCards());

export function createKanbanCard(input: {
  readonly title: string;
  readonly column?: KanbanColumnId;
  readonly sessionId?: string | null;
  readonly botName?: string | null;
}): KanbanCard {
  const card: KanbanCard = {
    id: `card-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: input.title.trim(),
    column: input.column ?? 'todo',
    sessionId: input.sessionId ?? null,
    botName: input.botName ?? null,
    createdAtIso: new Date().toISOString(),
  };
  const next = [...$kanbanCards.get(), card];
  $kanbanCards.set(next);
  saveCards(next);
  return card;
}

export function moveKanbanCard(cardId: string, nextColumn: KanbanColumnId): void {
  const next = $kanbanCards.get().map((c) =>
    c.id === cardId ? { ...c, column: nextColumn } : c,
  );
  $kanbanCards.set(next);
  saveCards(next);
}

export function updateKanbanCardTitle(cardId: string, nextTitle: string): void {
  const clean = nextTitle.trim();
  if (!clean) return;
  const next = $kanbanCards.get().map((c) =>
    c.id === cardId ? { ...c, title: clean } : c,
  );
  $kanbanCards.set(next);
  saveCards(next);
}

export function deleteKanbanCard(cardId: string): void {
  const next = $kanbanCards.get().filter((c) => c.id !== cardId);
  $kanbanCards.set(next);
  saveCards(next);
}
