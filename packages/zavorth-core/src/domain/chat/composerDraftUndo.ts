/**
 * Composer Draft Undo/Redo Stack (§7.1).
 *
 * Implements legacy composer editing semantics:
 * 1. Bounded stack depth (drops oldest entries when capacity is exceeded).
 * 2. Typing coalescing (consecutive typing bursts within coalesceWindowMs update the current point).
 * 3. Dirty edit guard (does not record duplicate identical draft strings).
 * 4. withUndoPoint helper (records explicit before/after undo boundaries for programmatic edits).
 * 5. Full undo / redo symmetry with cursor/selection preservation.
 * 6. Session change reset support.
 */

export interface ComposerDraftPoint {
  readonly text: string;
  readonly selectionStart?: number | undefined;
  readonly selectionEnd?: number | undefined;
  readonly timestamp: number;
}

export interface ComposerDraftUndoOptions {
  /** Maximum number of history entries retained on each stack. Default: 50. */
  readonly maxDepth?: number | undefined;
  /** Coalesce duration window in milliseconds for typing bursts. Default: 600ms. */
  readonly coalesceWindowMs?: number | undefined;
}

export interface RecordUndoPointOptions {
  /** Forces creating a distinct undo point instead of coalescing. */
  readonly forceNew?: boolean | undefined;
}

export interface ComposerDraftUndoStack {
  recordUndoPoint(
    text: string,
    selection?: { start: number; end: number },
    options?: RecordUndoPointOptions,
  ): boolean;
  withUndoPoint<T>(
    action: () => T,
    currentText: string,
    selection?: { start: number; end: number },
  ): T;
  canUndo(): boolean;
  canRedo(): boolean;
  undo(currentText: string, selection?: { start: number; end: number }): ComposerDraftPoint | null;
  redo(currentText: string, selection?: { start: number; end: number }): ComposerDraftPoint | null;
  reset(initialText?: string): void;
  listUndoStack(): readonly ComposerDraftPoint[];
  listRedoStack(): readonly ComposerDraftPoint[];
  getDepth(): number;
}

export const DEFAULT_MAX_DRAFT_UNDO_DEPTH = 50;
export const DEFAULT_TYPING_COALESCE_MS = 600;

export function createComposerDraftUndoStack(
  options: ComposerDraftUndoOptions = {},
): ComposerDraftUndoStack {
  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DRAFT_UNDO_DEPTH;
  const coalesceWindowMs = options.coalesceWindowMs ?? DEFAULT_TYPING_COALESCE_MS;

  const undoStack: ComposerDraftPoint[] = [];
  const redoStack: ComposerDraftPoint[] = [];
  let lastRecordedPoint: ComposerDraftPoint | null = null;

  function pushUndo(point: ComposerDraftPoint): void {
    undoStack.push(point);
    if (undoStack.length > maxDepth) {
      undoStack.shift();
    }
  }

  function pushRedo(point: ComposerDraftPoint): void {
    redoStack.push(point);
    if (redoStack.length > maxDepth) {
      redoStack.shift();
    }
  }

  return {
    recordUndoPoint(
      text: string,
      selection?: { start: number; end: number },
      recordOptions?: RecordUndoPointOptions,
    ): boolean {
      const now = Date.now();
      const newPoint: ComposerDraftPoint = {
        text,
        selectionStart: selection?.start,
        selectionEnd: selection?.end,
        timestamp: now,
      };

      // Dirty edit guard: never record identical text back-to-back
      if (lastRecordedPoint !== null && lastRecordedPoint.text === text) {
        return false;
      }

      if (lastRecordedPoint === null) {
        lastRecordedPoint = newPoint;
        return true;
      }

      const isCoalescing =
        !recordOptions?.forceNew &&
        now - lastRecordedPoint.timestamp <= coalesceWindowMs &&
        Math.abs(text.length - lastRecordedPoint.text.length) <= 2;

      if (isCoalescing) {
        // Typing burst coalesces into current active working point
        lastRecordedPoint = newPoint;
        redoStack.length = 0;
        return true;
      }

      // Commit previous baseline to undo stack before starting new point
      pushUndo(lastRecordedPoint);
      lastRecordedPoint = newPoint;
      redoStack.length = 0;
      return true;
    },

    withUndoPoint<T>(
      action: () => T,
      currentText: string,
      selection?: { start: number; end: number },
    ): T {
      const now = Date.now();
      const checkpoint: ComposerDraftPoint = {
        text: currentText,
        selectionStart: selection?.start,
        selectionEnd: selection?.end,
        timestamp: now,
      };

      if (lastRecordedPoint !== null && lastRecordedPoint.text !== currentText) {
        pushUndo(lastRecordedPoint);
      } else if (lastRecordedPoint === null && currentText.length > 0) {
        pushUndo(checkpoint);
      }

      lastRecordedPoint = checkpoint;
      redoStack.length = 0;

      const result = action();
      return result;
    },

    canUndo(): boolean {
      return undoStack.length > 0;
    },

    canRedo(): boolean {
      return redoStack.length > 0;
    },

    undo(currentText: string, selection?: { start: number; end: number }): ComposerDraftPoint | null {
      if (undoStack.length === 0) {
        return null;
      }

      const now = Date.now();
      const currentPoint: ComposerDraftPoint = {
        text: currentText,
        selectionStart: selection?.start,
        selectionEnd: selection?.end,
        timestamp: now,
      };

      pushRedo(currentPoint);

      const target = undoStack.pop() ?? null;
      lastRecordedPoint = target;
      return target;
    },

    redo(currentText: string, selection?: { start: number; end: number }): ComposerDraftPoint | null {
      if (redoStack.length === 0) {
        return null;
      }

      const now = Date.now();
      const currentPoint: ComposerDraftPoint = {
        text: currentText,
        selectionStart: selection?.start,
        selectionEnd: selection?.end,
        timestamp: now,
      };

      pushUndo(currentPoint);

      const target = redoStack.pop() ?? null;
      lastRecordedPoint = target;
      return target;
    },

    reset(initialText = ''): void {
      undoStack.length = 0;
      redoStack.length = 0;
      lastRecordedPoint = initialText.length > 0
        ? {
            text: initialText,
            timestamp: Date.now(),
          }
        : null;
    },

    listUndoStack(): readonly ComposerDraftPoint[] {
      return [...undoStack];
    },

    listRedoStack(): readonly ComposerDraftPoint[] {
      return [...redoStack];
    },

    getDepth(): number {
      return undoStack.length;
    },
  };
}
