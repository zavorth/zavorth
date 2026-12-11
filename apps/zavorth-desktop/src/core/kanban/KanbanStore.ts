import { atom } from 'nanostores';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import { rendererLogger } from '../logging/rendererLogger.js';

export type KanbanColumnId = 'todo' | 'in_progress' | 'done';
export type KanbanPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface KanbanCard {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly priority?: KanbanPriority;
  readonly column: KanbanColumnId;
  readonly sessionId: string | null;
  readonly botName: string | null;
  readonly createdAtIso: string;
  readonly updatedAtIso?: string;
}

interface BackendKanbanTask {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly column: string;
  readonly priority: string;
  readonly assigneeSubagentId?: string;
  readonly createdAt: number;
  readonly updatedAt: number;
}

interface BackendBoardResponse {
  readonly columns?: Record<string, readonly BackendKanbanTask[]>;
}

const PRIORITY_CYCLE: readonly KanbanPriority[] = ['low', 'medium', 'high', 'urgent'];
const STORAGE_KEY = 'zavorth.kanban.cards';

function toBackendColumn(col: KanbanColumnId): 'TODO' | 'RUNNING' | 'DONE' {
  if (col === 'in_progress') return 'RUNNING';
  if (col === 'done') return 'DONE';
  return 'TODO';
}

function fromBackendColumn(col: string): KanbanColumnId {
  const upper = col.toUpperCase();
  if (upper === 'DONE') return 'done';
  if (upper === 'RUNNING' || upper === 'REVIEW' || upper === 'AUTO_REPAIR') return 'in_progress';
  return 'todo';
}

function toBackendPriority(priority?: KanbanPriority): 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT' {
  return (priority ?? 'medium').toUpperCase() as 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
}

function fromBackendPriority(priority: string): KanbanPriority {
  const lower = priority.toLowerCase();
  if (lower === 'low' || lower === 'medium' || lower === 'high' || lower === 'urgent') {
    return lower;
  }
  return 'medium';
}

function mapBackendTaskToCard(task: BackendKanbanTask): KanbanCard {
  return {
    id: task.id,
    title: task.title,
    ...(task.description ? { description: task.description } : {}),
    priority: fromBackendPriority(task.priority),
    column: fromBackendColumn(task.column),
    sessionId: null,
    botName: task.assigneeSubagentId ?? null,
    createdAtIso: new Date(task.createdAt || Date.now()).toISOString(),
    updatedAtIso: new Date(task.updatedAt || Date.now()).toISOString(),
  };
}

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
  } catch (error) { rendererLogger.debug('Ignore storage quota errors', error); }
}

export const $kanbanCards = atom<readonly KanbanCard[]>(loadCards());

/** Pulls the authoritative board state from the live Zavorth backend (`GET /api/kanban/board`). */
export async function syncKanbanFromBackend(): Promise<boolean> {
  const res = await fetchGatewayHttpJson<BackendBoardResponse>('/api/kanban/board');
  if (!res.ok || !res.data?.columns) {
    return false;
  }
  const flattened: KanbanCard[] = [];
  for (const tasks of Object.values(res.data.columns)) {
    if (!Array.isArray(tasks)) continue;
    for (const task of tasks) {
      flattened.push(mapBackendTaskToCard(task));
    }
  }
  $kanbanCards.set(flattened);
  saveCards(flattened);
  return true;
}

export function createKanbanCard(input: {
  readonly title: string;
  readonly description?: string;
  readonly priority?: KanbanPriority;
  readonly column?: KanbanColumnId;
  readonly sessionId?: string | null;
  readonly botName?: string | null;
}): KanbanCard {
  const nowIso = new Date().toISOString();
  const tempId = `card-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const card: KanbanCard = {
    id: tempId,
    title: input.title.trim(),
    ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    priority: input.priority ?? 'medium',
    column: input.column ?? 'todo',
    sessionId: input.sessionId ?? null,
    botName: input.botName ?? null,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
  const next = [...$kanbanCards.get(), card];
  $kanbanCards.set(next);
  saveCards(next);

  void fetchGatewayHttpJson<BackendKanbanTask>('/api/kanban/tasks', {
    method: 'POST',
    body: JSON.stringify({
      title: card.title,
      description: card.description,
      priority: toBackendPriority(card.priority),
      column: toBackendColumn(card.column),
    }),
  }).then((res) => {
    if (res.ok && res.data?.id) {
      const synced = mapBackendTaskToCard(res.data);
      const replaced = $kanbanCards.get().map((c) => (c.id === tempId ? { ...synced, sessionId: card.sessionId } : c));
      $kanbanCards.set(replaced);
      saveCards(replaced);
    }
  });

  return card;
}

export function moveKanbanCard(cardId: string, nextColumn: KanbanColumnId): void {
  const nowIso = new Date().toISOString();
  const next = $kanbanCards.get().map((c) =>
    c.id === cardId ? { ...c, column: nextColumn, updatedAtIso: nowIso } : c,
  );
  $kanbanCards.set(next);
  saveCards(next);

  void fetchGatewayHttpJson(`/api/kanban/tasks/${encodeURIComponent(cardId)}/move`, {
    method: 'POST',
    body: JSON.stringify({ targetColumn: toBackendColumn(nextColumn) }),
  });
}

export function updateKanbanCardTitle(cardId: string, nextTitle: string): void {
  updateKanbanCard(cardId, { title: nextTitle });
}

export function updateKanbanCardDescription(cardId: string, description: string): void {
  updateKanbanCard(cardId, { description });
}

export function cycleKanbanCardPriority(cardId: string): KanbanPriority {
  let resolved: KanbanPriority = 'medium';
  const currentCard = $kanbanCards.get().find((c) => c.id === cardId);
  if (currentCard) {
    const current = currentCard.priority ?? 'medium';
    const nextIdx = (PRIORITY_CYCLE.indexOf(current) + 1) % PRIORITY_CYCLE.length;
    resolved = PRIORITY_CYCLE[nextIdx] ?? 'medium';
    updateKanbanCard(cardId, { priority: resolved });
  }
  return resolved;
}

export function updateKanbanCard(
  cardId: string,
  patch: {
    readonly title?: string;
    readonly description?: string;
    readonly priority?: KanbanPriority;
    readonly column?: KanbanColumnId;
    readonly botName?: string | null;
  },
): void {
  const nowIso = new Date().toISOString();
  const next = $kanbanCards.get().map((c) => {
    if (c.id !== cardId) return c;
    const cleanTitle = patch.title !== undefined ? patch.title.trim() || c.title : c.title;
    const cleanDesc =
      patch.description !== undefined ? patch.description.trim() || undefined : c.description;
    return {
      ...c,
      title: cleanTitle,
      description: cleanDesc,
      priority: patch.priority ?? c.priority ?? 'medium',
      column: patch.column ?? c.column,
      botName: patch.botName !== undefined ? patch.botName : c.botName,
      updatedAtIso: nowIso,
    };
  });
  $kanbanCards.set(next);
  saveCards(next);

  void fetchGatewayHttpJson(`/api/kanban/tasks/${encodeURIComponent(cardId)}`, {
    method: 'PUT',
    body: JSON.stringify({
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
      ...(patch.priority !== undefined ? { priority: toBackendPriority(patch.priority) } : {}),
      ...(patch.column !== undefined ? { column: toBackendColumn(patch.column) } : {}),
      ...(patch.botName !== undefined ? { assigneeSubagentId: patch.botName ?? '' } : {}),
    }),
  });
}

export function deleteKanbanCard(cardId: string): void {
  const next = $kanbanCards.get().filter((c) => c.id !== cardId);
  $kanbanCards.set(next);
  saveCards(next);

  void fetchGatewayHttpJson(`/api/kanban/tasks/${encodeURIComponent(cardId)}`, {
    method: 'DELETE',
  });
}

/** Merges board cards pushed via custom runtime sync events. */
export function applyAgentKanbanCards(incomingCards: readonly KanbanCard[]): void {
  const byId = new Map<string, KanbanCard>();
  for (const existing of $kanbanCards.get()) {
    byId.set(existing.id, existing);
  }
  for (const incoming of incomingCards) {
    byId.set(incoming.id, incoming);
  }
  const next = [...byId.values()];
  $kanbanCards.set(next);
  saveCards(next);
}

if (typeof window !== 'undefined') {
  window.addEventListener('zavorth:kanban:sync', (event: Event) => {
    const detail = (event as CustomEvent<{ cards?: readonly KanbanCard[] }>).detail;
    if (detail?.cards && Array.isArray(detail.cards)) {
      applyAgentKanbanCards(detail.cards);
    }
  });
}
