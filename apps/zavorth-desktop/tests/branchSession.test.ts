import { describe, expect, it } from 'vitest';
import {
  activeSessionIdStore,
  branchSession,
  sessionsStore,
  type WorkspaceSession,
} from '../src/core/session/SessionBus';

describe('branchSession (Wave 1 — Conversation Branching)', () => {
  it('clones all messages into an independent branch without mutating the source session', async () => {
    const original: WorkspaceSession = {
      id: 'sess-origin-1',
      title: 'Architecture Review',
      isPinned: false,
      statusIndicator: 'blue',
      createdAt: 1000,
      updatedAt: 2000,
      messages: [
        {
          id: 'm1',
          role: 'user',
          content: 'Design the adapter layer',
          timestamp: 1000,
        },
        {
          id: 'm2',
          role: 'assistant',
          content: 'Here is the decoupled port contract.',
          timestamp: 1500,
        },
      ],
      subagents: [],
      activeTasks: [],
    };

    sessionsStore.set([original]);
    activeSessionIdStore.set(original.id);

    const branchId = await branchSession(original.id, async () => 'sess-branch-1');
    expect(branchId).toBeTruthy();
    expect(branchId).not.toBe(original.id);
    expect(activeSessionIdStore.get()).toBe(branchId);

    const allSessions = sessionsStore.get();
    expect(allSessions.length).toBe(2);

    const branched = allSessions.find((s) => s.id === branchId);
    const sourceAfter = allSessions.find((s) => s.id === original.id);
    expect(branched?.title).toBe('Architecture Review (Branch)');
    expect(branched?.messages.length).toBe(2);
    expect(branched?.messages[0]?.content).toBe('Design the adapter layer');
    expect(sourceAfter?.messages.length).toBe(2);
    expect(branched?.messages[0]).not.toBe(sourceAfter?.messages[0]);
  });

  it('returns null cleanly when target session does not exist', async () => {
    sessionsStore.set([]);
    activeSessionIdStore.set(null);
    const result = await branchSession('non-existent');
    expect(result).toBeNull();
  });
});
