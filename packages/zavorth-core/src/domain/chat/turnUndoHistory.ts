/**
 * Reversible per-turn undo/redo history for chat turns.
 */

export interface TurnSnapshot {
  readonly turnId: string;
  readonly prompt: string;
  readonly messageIds: readonly string[];
  readonly timestamp: number;
}

export interface TurnUndoHistory {
  push(snapshot: TurnSnapshot): void;
  canUndo(): boolean;
  canRedo(): boolean;
  undo(): TurnSnapshot | null;
  redo(): TurnSnapshot | null;
  listUndoStack(): readonly TurnSnapshot[];
  listRedoStack(): readonly TurnSnapshot[];
  clear(): void;
}

export function createTurnUndoHistory(): TurnUndoHistory {
  const undoStack: TurnSnapshot[] = [];
  const redoStack: TurnSnapshot[] = [];

  return {
    push(snapshot: TurnSnapshot): void {
      undoStack.push(snapshot);
      redoStack.length = 0;
    },

    canUndo(): boolean {
      return undoStack.length > 0;
    },

    canRedo(): boolean {
      return redoStack.length > 0;
    },

    undo(): TurnSnapshot | null {
      const entry = undoStack.pop() ?? null;
      if (entry) {
        redoStack.push(entry);
      }
      return entry;
    },

    redo(): TurnSnapshot | null {
      const entry = redoStack.pop() ?? null;
      if (entry) {
        undoStack.push(entry);
      }
      return entry;
    },

    listUndoStack(): readonly TurnSnapshot[] {
      return [...undoStack];
    },

    listRedoStack(): readonly TurnSnapshot[] {
      return [...redoStack];
    },

    clear(): void {
      undoStack.length = 0;
      redoStack.length = 0;
    },
  };
}
