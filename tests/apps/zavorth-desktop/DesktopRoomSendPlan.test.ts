import { planComposerSend } from '../../../apps/zavorth-desktop/src/core/gateway/roomSendPlan';

describe('where the composer sends a message', () => {
  it('hands the message to the open room', () => {
    const plan = planComposerSend({ groupId: 'room-1', sessionId: 'session-a' });

    expect(plan.target).toEqual({ kind: 'room', groupId: 'room-1' });
  });

  it('keeps the local mention fan-out out of a room', () => {
    const plan = planComposerSend({ groupId: 'room-1', sessionId: 'session-a' });

    expect(plan.deliverMentionsLocally).toBe(false);
  });

  it('falls back to the session when no room is open', () => {
    const plan = planComposerSend({ groupId: null, sessionId: 'session-a' });

    expect(plan.target).toEqual({ kind: 'session', sessionId: 'session-a' });
    expect(plan.deliverMentionsLocally).toBe(true);
  });

  it('treats an empty room id as no room', () => {
    const plan = planComposerSend({ groupId: '   ', sessionId: 'session-a' });

    expect(plan.target).toEqual({ kind: 'session', sessionId: 'session-a' });
  });
});
