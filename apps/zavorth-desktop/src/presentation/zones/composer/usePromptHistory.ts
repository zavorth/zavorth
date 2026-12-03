import { useRef, useCallback } from 'react';
import { sessionsStore, activeSessionIdStore } from '@/core/session/SessionBus';

/**
 * Manages keyboard-driven prompt history navigation within the composer textarea.
 *
 * - ArrowUp: recalls the previous user-sent message when cursor is at position 0 or input is empty.
 * - ArrowDown: navigates forward through history, restoring the in-progress draft on the last step.
 * - Maintains the current unsubmitted draft in memory across navigation so it can be restored.
 */
export interface UsePromptHistoryOptions {
  readonly prompt: string;
  readonly setPrompt: (value: string) => void;
  readonly textareaRef: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
}

export interface UsePromptHistoryResult {
  readonly handleHistoryKeyDown: (
    e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => boolean;
}

export function usePromptHistory({
  prompt,
  setPrompt,
  textareaRef,
}: UsePromptHistoryOptions): UsePromptHistoryResult {
  // -1 means "not navigating history" (at the live draft)
  const historyIndexRef = useRef<number>(-1);
  // Saved draft before entering history navigation
  const savedDraftRef = useRef<string>('');

  const getUserMessages = useCallback((): readonly string[] => {
    const sessionId = activeSessionIdStore.get();
    const allSessions = [
      ...sessionsStore.get(),
    ];
    const session = allSessions.find((s) => s.id === sessionId);
    if (!session?.messages) return [];
    return session.messages
      .filter((m) => m.role === 'user')
      .map((m) => m.content)
      .reverse(); // most recent first
  }, []);

  const handleHistoryKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>): boolean => {
      const textarea = textareaRef.current;
      const cursorAtStart =
        !textarea || textarea.selectionStart === 0 || prompt === '';

      if (e.key === 'ArrowUp' && cursorAtStart) {
        const history = getUserMessages();
        if (history.length === 0) return false;

        // Save draft when first entering history navigation
        if (historyIndexRef.current === -1) {
          savedDraftRef.current = prompt;
        }

        const nextIndex = historyIndexRef.current + 1;
        if (nextIndex < history.length) {
          historyIndexRef.current = nextIndex;
          const entry = history[nextIndex];
          if (entry !== undefined) {
            setPrompt(entry);
            // Move cursor to end after state update
            requestAnimationFrame(() => {
              const el = textareaRef.current;
              if (el) {
                el.selectionStart = entry.length;
                el.selectionEnd = entry.length;
              }
            });
          }
          return true;
        }
        return false;
      }

      if (e.key === 'ArrowDown' && historyIndexRef.current >= 0) {
        const nextIndex = historyIndexRef.current - 1;
        if (nextIndex < 0) {
          // Restore in-progress draft
          historyIndexRef.current = -1;
          setPrompt(savedDraftRef.current);
          return true;
        }

        const history = getUserMessages();
        historyIndexRef.current = nextIndex;
        const entry = history[nextIndex];
        if (entry !== undefined) {
          setPrompt(entry);
          requestAnimationFrame(() => {
            const el = textareaRef.current;
            if (el) {
              el.selectionStart = entry.length;
              el.selectionEnd = entry.length;
            }
          });
        }
        return true;
      }

      // Any other key resets history navigation index to live
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') {
        historyIndexRef.current = -1;
      }

      return false;
    },
    [getUserMessages, prompt, setPrompt, textareaRef],
  );

  return { handleHistoryKeyDown };
}
