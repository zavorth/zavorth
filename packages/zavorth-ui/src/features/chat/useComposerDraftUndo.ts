import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createComposerDraftUndoStack,
  type ComposerDraftPoint,
  type ComposerDraftUndoOptions,
  type ComposerDraftUndoStack,
  type RecordUndoPointOptions,
} from '@zavorth/core';

export interface UseComposerDraftUndoOptions extends ComposerDraftUndoOptions {
  readonly initialText?: string | undefined;
  readonly sessionId?: string | undefined;
  readonly onDraftChange?: ((text: string) => void) | undefined;
}

export interface UseComposerDraftUndoReturn {
  readonly draft: string;
  readonly setDraft: (next: string | ((prev: string) => string)) => void;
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
      syncCapabilities();
    }
  }, [currentSessionId, options.initialText, stack, syncCapabilities]);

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

  const recordUndoPoint = useCallback(
    (
      text: string,
      selection?: { start: number; end: number },
      recordOpts?: RecordUndoPointOptions,
    ): boolean => {
      const recorded = stack.recordUndoPoint(text, selection, recordOpts);
      syncCapabilities();
      return recorded;
    },
    [stack, syncCapabilities],
  );

  const withUndoPoint = useCallback(
    <T>(action: () => T, selection?: { start: number; end: number }): T => {
      const result = stack.withUndoPoint(action, draft, selection);
      syncCapabilities();
      return result;
    },
    [draft, stack, syncCapabilities],
  );

  const undo = useCallback(
    (selection?: { start: number; end: number }): ComposerDraftPoint | null => {
      const restored = stack.undo(draft, selection);
      if (restored) {
        setDraftState(restored.text);
        options.onDraftChange?.(restored.text);
      }
      syncCapabilities();
      return restored;
    },
    [draft, options, stack, syncCapabilities],
  );

  const redo = useCallback(
    (selection?: { start: number; end: number }): ComposerDraftPoint | null => {
      const restored = stack.redo(draft, selection);
      if (restored) {
        setDraftState(restored.text);
        options.onDraftChange?.(restored.text);
      }
      syncCapabilities();
      return restored;
    },
    [draft, options, stack, syncCapabilities],
  );

  const reset = useCallback(
    (initialText = '') => {
      stack.reset(initialText);
      setDraftState(initialText);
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

      if (e.key === 'z' || e.key === 'Z') {
        if (e.shiftKey) {
          // Redo: Ctrl+Shift+Z or Cmd+Shift+Z
          e.preventDefault();
          redo();
          return true;
        }
        // Undo: Ctrl+Z or Cmd+Z
        e.preventDefault();
        undo();
        return true;
      }

      if (e.key === 'y' || e.key === 'Y') {
        // Redo: Ctrl+Y
        e.preventDefault();
        redo();
        return true;
      }

      return false;
    },
    [undo, redo],
  );

  return {
    draft,
    setDraft,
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
