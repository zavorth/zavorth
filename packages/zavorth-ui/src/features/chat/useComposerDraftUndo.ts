import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createComposerDraftUndoStack,
  type ComposerDraftAttachment,
  type ComposerDraftPoint,
  type ComposerDraftUndoOptions,
  type ComposerDraftUndoStack,
  type RecordUndoPointOptions,
} from '@zavorth/core';

export interface UseComposerDraftUndoOptions extends ComposerDraftUndoOptions {
  readonly initialText?: string | undefined;
  readonly initialAttachments?: readonly ComposerDraftAttachment[] | undefined;
  readonly sessionId?: string | undefined;
  readonly onDraftChange?: ((text: string) => void) | undefined;
  readonly onAttachmentsChange?: ((attachments: readonly ComposerDraftAttachment[]) => void) | undefined;
}

export interface UseComposerDraftUndoReturn {
  readonly draft: string;
  readonly setDraft: (next: string | ((prev: string) => string)) => void;
  readonly attachments: readonly ComposerDraftAttachment[];
  readonly setAttachments: (
    next:
      | readonly ComposerDraftAttachment[]
      | ((prev: readonly ComposerDraftAttachment[]) => readonly ComposerDraftAttachment[]),
  ) => void;
  readonly recordUndoPoint: (
    text: string,
    selection?: { start: number; end: number },
    options?: RecordUndoPointOptions,
  ) => boolean;
  readonly withUndoPoint: <T>(
    action: () => T,
    selection?: { start: number; end: number },
  ) => T;
  readonly undo: (selection?: { start: number; end: number }) => ComposerDraftPoint | null;
  readonly redo: (selection?: { start: number; end: number }) => ComposerDraftPoint | null;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly reset: (initialText?: string) => void;
  readonly handleKeyDown: (e: React.KeyboardEvent<HTMLElement>) => boolean;
  readonly stack: ComposerDraftUndoStack;
}

export function useComposerDraftUndo(
  options: UseComposerDraftUndoOptions = {},
): UseComposerDraftUndoReturn {
  const [draft, setDraftState] = useState<string>(options.initialText ?? '');
  const [attachments, setAttachmentsState] = useState<readonly ComposerDraftAttachment[]>(
    options.initialAttachments ?? [],
  );
  const stackRef = useRef<ComposerDraftUndoStack | null>(null);

  if (stackRef.current === null) {
    stackRef.current = createComposerDraftUndoStack({
      maxDepth: options.maxDepth,
      coalesceWindowMs: options.coalesceWindowMs,
    });
    if (options.initialText) {
      stackRef.current.reset(options.initialText);
    }
  }

  const stack = stackRef.current;
  const [canUndoState, setCanUndoState] = useState<boolean>(false);
  const [canRedoState, setCanRedoState] = useState<boolean>(false);

  const syncCapabilities = useCallback(() => {
    setCanUndoState(stack.canUndo());
    setCanRedoState(stack.canRedo());
  }, [stack]);

  // Reset on session change
  const currentSessionId = options.sessionId;
  const prevSessionIdRef = useRef(currentSessionId);
  useEffect(() => {
    if (currentSessionId !== prevSessionIdRef.current) {
      prevSessionIdRef.current = currentSessionId;
      stack.reset(options.initialText ?? '');
      setDraftState(options.initialText ?? '');
      setAttachmentsState(options.initialAttachments ?? []);
      syncCapabilities();
    }
  }, [currentSessionId, options.initialText, options.initialAttachments, stack, syncCapabilities]);

  const setDraft = useCallback(
    (next: string | ((prev: string) => string)) => {
      setDraftState((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        options.onDraftChange?.(resolved);
        return resolved;
      });
    },
    [options],
  );

  const onAttachmentsChangeRef = useRef(options.onAttachmentsChange);
  onAttachmentsChangeRef.current = options.onAttachmentsChange;
  const didMountAttachmentsRef = useRef(false);
  useEffect(() => {
    if (!didMountAttachmentsRef.current) {
      didMountAttachmentsRef.current = true;
      return;
    }
    onAttachmentsChangeRef.current?.(attachments);
  }, [attachments]);

  const setAttachments = useCallback(
    (
      next:
        | readonly ComposerDraftAttachment[]
        | ((prev: readonly ComposerDraftAttachment[]) => readonly ComposerDraftAttachment[]),
    ) => {
      setAttachmentsState((prev) => (typeof next === 'function' ? next(prev) : next));
    },
    [],
  );

  const recordUndoPoint = useCallback(
    (
      text: string,
      selection?: { start: number; end: number },
      recordOpts?: RecordUndoPointOptions,
    ): boolean => {
      const recorded = stack.recordUndoPoint(text, selection, {
        ...recordOpts,
        attachments: recordOpts?.attachments ?? attachments,
      });
      syncCapabilities();
      return recorded;
    },
    [attachments, stack, syncCapabilities],
  );

  const withUndoPoint = useCallback(
    <T>(action: () => T, selection?: { start: number; end: number }): T => {
      const result = stack.withUndoPoint(action, draft, selection, attachments);
      syncCapabilities();
      return result;
    },
    [attachments, draft, stack, syncCapabilities],
  );

  const undo = useCallback(
    (selection?: { start: number; end: number }): ComposerDraftPoint | null => {
      const restored = stack.undo(draft, selection, attachments);
      if (restored) {
        setDraftState(restored.text);
        options.onDraftChange?.(restored.text);
        if (restored.attachments !== undefined) {
          setAttachmentsState(restored.attachments);
        }
      }
      syncCapabilities();
      return restored;
    },
    [attachments, draft, options, stack, syncCapabilities],
  );

  const redo = useCallback(
    (selection?: { start: number; end: number }): ComposerDraftPoint | null => {
      const restored = stack.redo(draft, selection, attachments);
      if (restored) {
        setDraftState(restored.text);
        options.onDraftChange?.(restored.text);
        if (restored.attachments !== undefined) {
          setAttachmentsState(restored.attachments);
        }
      }
      syncCapabilities();
      return restored;
    },
    [attachments, draft, options, stack, syncCapabilities],
  );

  const reset = useCallback(
    (initialText = '') => {
      stack.reset(initialText);
      setDraftState(initialText);
      setAttachmentsState([]);
      syncCapabilities();
    },
    [stack, syncCapabilities],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>): boolean => {
      const isMod = e.ctrlKey || e.metaKey;
      if (!isMod || e.altKey) {
        return false;
      }

      const target = e.currentTarget as HTMLInputElement | HTMLTextAreaElement;
      const hasSelection =
        typeof target.selectionStart === 'number' && typeof target.selectionEnd === 'number';
      const currentSelection = hasSelection
        ? { start: target.selectionStart ?? 0, end: target.selectionEnd ?? 0 }
        : undefined;

      const applyRestoredSelection = (restored: ComposerDraftPoint | null) => {
        if (!restored || typeof target.setSelectionRange !== 'function') return;
        const start = restored.selectionStart ?? restored.text.length;
        const end = restored.selectionEnd ?? start;
        const schedule = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : queueMicrotask;
        schedule(() => {
          target.setSelectionRange(start, end);
        });
      };

      if (e.key === 'z' || e.key === 'Z') {
        if (e.shiftKey) {
          if (!stack.canRedo()) {
            return false;
          }
          // Redo: Ctrl+Shift+Z or Cmd+Shift+Z
          e.preventDefault();
          const restored = redo(currentSelection);
          applyRestoredSelection(restored);
          return true;
        }
        if (!stack.canUndo()) {
          return false;
        }
        // Undo: Ctrl+Z or Cmd+Z
        e.preventDefault();
        const restored = undo(currentSelection);
        applyRestoredSelection(restored);
        return true;
      }

      if (e.key === 'y' || e.key === 'Y') {
        if (!stack.canRedo()) {
          return false;
        }
        // Redo: Ctrl+Y
        e.preventDefault();
        const restored = redo(currentSelection);
        applyRestoredSelection(restored);
        return true;
      }

      return false;
    },
    [undo, redo, stack],
  );

  return {
    draft,
    setDraft,
    attachments,
    setAttachments,
    recordUndoPoint,
    withUndoPoint,
    undo,
    redo,
    canUndo: canUndoState,
    canRedo: canRedoState,
    reset,
    handleKeyDown,
    stack,
  };
}
