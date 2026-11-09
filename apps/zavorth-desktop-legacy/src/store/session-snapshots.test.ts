import { beforeEach, describe, expect, it } from 'vitest';

import { textPart } from '@/lib/chat-messages';
import { $sessionStates } from './session-states';
import {
  $sessionSnapshots,
  createSnapshot,
  deleteSnapshot,
  listSnapshots,
  restoreSnapshot,
} from './session-snapshots';

describe('session-snapshots store', () => {
  const sessionId = 'session_snap_test';

  beforeEach(() => {
    $sessionSnapshots.set({});
    $sessionStates.set({
      [sessionId]: {
        storedSessionId: sessionId,
        messages: [
          { id: 'm1', role: 'user', parts: [textPart('Initialize project')], timestamp: 100 },
          { id: 'm2', role: 'assistant', parts: [textPart('Project initialized')], timestamp: 200 },
        ],
        busy: false,
        awaitingResponse: false,
        streamId: null,
        sawAssistantPayload: true,
        pendingBranchGroup: null,
        interrupted: false,
        turnStartedAt: null,
      } as any,
    });
  });

  it('creates and lists snapshots with custom name', () => {
    const snap = createSnapshot(sessionId, 'After setup');

    expect(snap.id).toContain('snap_');
    expect(snap.name).toBe('After setup');
    expect(snap.messageCount).toBe(2);

    const list = listSnapshots(sessionId);
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe(snap.id);
  });

  it('restores previous snapshot message state into session', () => {
    const checkpoint = createSnapshot(sessionId, 'Checkpoint 1');

    // Simulate appending new messages to current state
    $sessionStates.set({
      [sessionId]: {
        ...$sessionStates.get()[sessionId]!,
        messages: [
          ...$sessionStates.get()[sessionId]!.messages,
          { id: 'm3', role: 'user', parts: [textPart('Dangerous modification')], timestamp: 300 },
        ],
      },
    });

    expect($sessionStates.get()[sessionId]?.messages).toHaveLength(3);

    // Restore to checkpoint 1
    const restored = restoreSnapshot(sessionId, checkpoint.id);
    expect(restored).toBe(true);
    expect($sessionStates.get()[sessionId]?.messages).toHaveLength(2);
    expect($sessionStates.get()[sessionId]?.messages.some((m) => m.id === 'm3')).toBe(false);
  });

  it('deletes snapshot cleanly', () => {
    const snap = createSnapshot(sessionId, 'Temporary');
    expect(listSnapshots(sessionId)).toHaveLength(1);

    const deleted = deleteSnapshot(sessionId, snap.id);
    expect(deleted).toBe(true);
    expect(listSnapshots(sessionId)).toHaveLength(0);
  });
});
