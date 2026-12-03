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

export interface ComposerDraftAttachment {
  readonly id: string;
  readonly name: string;
  readonly kind: 'file' | 'element';
  readonly path?: string | undefined;
  readonly selector?: string | undefined;
  readonly text?: string | undefined;
  readonly elementId?: string | undefined;
  readonly tag?: string | undefined;
  readonly summary?: string | undefined;
}

export interface ComposerDraftPoint {
  readonly text: string;
  readonly selectionStart?: number | undefined;
  readonly selectionEnd?: number | undefined;
  readonly attachments?: readonly ComposerDraftAttachment[] | undefined;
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
  readonly attachments?: readonly ComposerDraftAttachment[] | undefined;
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
    attachments?: readonly ComposerDraftAttachment[],
  ): T;
  canUndo(): boolean;
  canRedo(): boolean;
  undo(
    currentText: string,
    selection?: { start: number; end: number },
    attachments?: readonly ComposerDraftAttachment[],
  ): ComposerDraftPoint | null;
  redo(
    currentText: string,
    selection?: { start: number; end: number },
    attachments?: readonly ComposerDraftAttachment[],
  ): ComposerDraftPoint | null;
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
  let lastBurstTimestamp: number | null = null;
  let lastBurstTextLength: number | null = null;

  function cloneAttachments(
    attachments?: readonly ComposerDraftAttachment[],
  ): readonly ComposerDraftAttachment[] | undefined {
    if (!attachments) return undefined;
    return attachments.map((item) => ({ ...item }));
  }

  function attachmentsEqual(
    a?: readonly ComposerDraftAttachment[],
    b?: readonly ComposerDraftAttachment[],
  ): boolean {
    const left = a ?? [];
    const right = b ?? [];
    if (left.length !== right.length) return false;
    for (let i = 0; i < left.length; i += 1) {
      const l = left[i];
      const r = right[i];
      if (!l || !r) return false;
      if (
        l.id !== r.id ||
        l.name !== r.name ||
        l.kind !== r.kind ||
        l.selector !== r.selector ||
        l.text !== r.text
      ) {
        return false;
      }
    }
    return true;
  }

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
      preEditText: string,
      selection?: { start: number; end: number },
      recordOptions?: RecordUndoPointOptions,
    ): boolean {
      const now = Date.now();
      const top = undoStack[undoStack.length - 1];

      const isCoalescing =
        !recordOptions?.forceNew &&
        undoStack.length > 0 &&
        lastBurstTimestamp !== null &&
        now - lastBurstTimestamp <= coalesceWindowMs &&
        lastBurstTextLength !== null &&
        Math.abs(preEditText.length - lastBurstTextLength) <= 2;

      if (isCoalescing) {
        // Continue active typing burst while preserving the pre-burst baseline on top of undoStack
        lastBurstTimestamp = now;
        lastBurstTextLength = preEditText.length;
        redoStack.length = 0;
        return false;
      }

      // Dirty edit guard: do not push identical baseline back-to-back unless forced
      if (
        !recordOptions?.forceNew &&
        top !== undefined &&
        top.text === preEditText &&
        top.selectionStart === selection?.start &&
        top.selectionEnd === selection?.end &&
        attachmentsEqual(top.attachments, recordOptions?.attachments)
      ) {
        return false;
      }

      const baselinePoint: ComposerDraftPoint = {
        text: preEditText,
        selectionStart: selection?.start,
        selectionEnd: selection?.end,
        attachments: cloneAttachments(recordOptions?.attachments),
        timestamp: now,
      };

      pushUndo(baselinePoint);
      lastBurstTimestamp = recordOptions?.forceNew ? null : now;
      lastBurstTextLength = recordOptions?.forceNew ? null : preEditText.length;
      redoStack.length = 0;
      return true;
    },

    withUndoPoint<T>(
      action: () => T,
      currentText: string,
      selection?: { start: number; end: number },
      attachments?: readonly ComposerDraftAttachment[],
    ): T {
      this.recordUndoPoint(currentText, selection, { forceNew: true, attachments });
      return action();
    },

    canUndo(): boolean {
      return undoStack.length > 0;
    },

    canRedo(): boolean {
      return redoStack.length > 0;
    },

    undo(
      currentText: string,
      selection?: { start: number; end: number },
      attachments?: readonly ComposerDraftAttachment[],
    ): ComposerDraftPoint | null {
      if (undoStack.length === 0) {
        return null;
      }

      const now = Date.now();
      const currentPoint: ComposerDraftPoint = {
        text: currentText,
        selectionStart: selection?.start,
        selectionEnd: selection?.end,
        attachments: cloneAttachments(attachments),
        timestamp: now,
      };

      pushRedo(currentPoint);
      lastBurstTimestamp = null;
      lastBurstTextLength = null;

      return undoStack.pop() ?? null;
    },

    redo(
      currentText: string,
      selection?: { start: number; end: number },
      attachments?: readonly ComposerDraftAttachment[],
    ): ComposerDraftPoint | null {
      if (redoStack.length === 0) {
        return null;
      }

      const now = Date.now();
      const currentPoint: ComposerDraftPoint = {
        text: currentText,
        selectionStart: selection?.start,
        selectionEnd: selection?.end,
        attachments: cloneAttachments(attachments),
        timestamp: now,
      };

      pushUndo(currentPoint);
      lastBurstTimestamp = null;
      lastBurstTextLength = null;

      return redoStack.pop() ?? null;
    },

    reset(_initialText = ''): void {
      undoStack.length = 0;
      redoStack.length = 0;
      lastBurstTimestamp = null;
      lastBurstTextLength = null;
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
