import React, { useEffect, useRef } from 'react';
import { useStore } from '@nanostores/react';
import { activeSessionIdStore, botSessionsStore, sessionsStore } from '@/core/session/SessionBus';
import {
  findSession,
  lastTurnPromptTokens,
  loadContextWindow,
  resetContextWindow,
} from './ContextWindowStore.js';

/**
 * Single owner of the context-window read lifecycle.
 *
 * Mounted once by the shell so the rail, the statusbar and the composer all
 * read the same settled report. A finished turn reloads the report; the first
 * mount of a session does not, because nothing has changed yet.
 */
export const ContextWindowSync: React.FC = () => {
  const activeSessionId = useStore(activeSessionIdStore);
  const sessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);
  const lastSync = useRef<{ sessionId: string | null; turn: number | null }>({
    sessionId: null,
    turn: null,
  });

  const session = findSession(sessions, botSessions, activeSessionId);
  const turn = lastTurnPromptTokens(session);

  useEffect(() => {
    if (activeSessionId === null) {
      lastSync.current = { sessionId: null, turn: null };
      resetContextWindow();
      return;
    }
    const previous = lastSync.current;
    const turnMoved = previous.sessionId === activeSessionId && previous.turn !== turn;
    lastSync.current = { sessionId: activeSessionId, turn };
    void loadContextWindow(activeSessionId, { reload: turnMoved });
  }, [activeSessionId, turn]);

  return null;
};
