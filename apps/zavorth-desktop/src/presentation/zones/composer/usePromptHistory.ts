import { useCallback, useEffect, useRef } from 'react';
import { activeSessionIdStore, findSessionById } from '@/core/session/SessionBus';
import {
  deriveUserPromptHistory,
  isBrowsingPromptHistory,
  resetPromptHistory,
  stepPromptHistoryBack,
  stepPromptHistoryForward,
} from '@/core/composer/promptHistoryStore';

/**
 * Keyboard-driven prompt history for the composer textarea.
 *
 * - ArrowUp on an empty composer (or while already browsing) recalls older
 *   prompts; the in-progress draft is snapshotted on the first step.
 * - ArrowDown walks back toward the present and, past the newest entry,
 *   restores the snapshotted draft.
 *
 * The browse cursor lives in the per-session store, so a remount or a panel
 * switch does not lose the user's place. Leaving a session resets its cursor:
 * returning should start from the live draft, not from a stale recall.
 */
export interface UsePromptHistoryOptions {
  readonly prompt: string;
  readonly setPrompt: (value: string) => void;
  readonly textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  /** Session whose history and browse cursor this composer owns. */
  readonly sessionId?: string | null;
}

export interface UsePromptHistoryResult {
  readonly handleHistoryKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => boolean;
}

function userPromptHistory(sessionId: string | null | undefined): readonly string[] {
  const session = sessionId ? findSessionById(sessionId) : undefined;
  if (!session?.messages) return [];
  return deriveUserPromptHistory(session.messages, (message) => message.content);
}

export function usePromptHistory({
  prompt,
  setPrompt,
  textareaRef,
  sessionId,
}: UsePromptHistoryOptions): UsePromptHistoryResult {
  const boundSessionId = sessionId ?? activeSessionIdStore.get();
  const previousSessionIdRef = useRef(boundSessionId);

  useEffect(() => {
    const previous = previousSessionIdRef.current;
    if (previous !== boundSessionId) {
      resetPromptHistory(previous);
      previousSessionIdRef.current = boundSessionId;
    }
  }, [boundSessionId]);

  const placeCaretAtEnd = useCallback(
    (length: number) => {
      requestAnimationFrame(() => {
        const element = textareaRef.current;
        if (!element) return;
        element.selectionStart = length;
        element.selectionEnd = length;
      });
    },
    [textareaRef],
  );

  const handleHistoryKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>): boolean => {
      // Shift/Ctrl/Alt/Meta arrows belong to selection and word/line motion.
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return false;
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return false;

      const browsing = isBrowsingPromptHistory(boundSessionId);

      if (e.key === 'ArrowUp') {
        const textarea = textareaRef.current;
        const caretAtStart = !textarea || textarea.selectionStart === 0;
        // Never hijack a typed draft; only an empty composer — or an active
        // browse, where the prompt is a recalled entry — may step into history.
        if (!browsing && (prompt.trim() !== '' || !caretAtStart)) return false;

        const entry = stepPromptHistoryBack(
          boundSessionId,
          prompt,
          userPromptHistory(boundSessionId),
        );
        if (entry === null) return false;

        setPrompt(entry);
        placeCaretAtEnd(entry.length);
        return true;
      }

      if (!browsing) return false;
      const step = stepPromptHistoryForward(boundSessionId, userPromptHistory(boundSessionId));
      if (step === null) return false;

      setPrompt(step.text);
      placeCaretAtEnd(step.text.length);
      return true;
    },
    [boundSessionId, placeCaretAtEnd, prompt, setPrompt, textareaRef],
  );

  return { handleHistoryKeyDown };
}
