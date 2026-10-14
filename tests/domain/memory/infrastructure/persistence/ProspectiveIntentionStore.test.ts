import { describe, expect, it } from '@jest/globals';
import { ProspectiveIntentionStore } from '../../../../../src/domain/memory/infrastructure/persistence/ProspectiveIntentionStore.js';

describe('ProspectiveIntentionStore (F21.3)', () => {
  const baseTime = new Date('2026-09-18T10:00:00.000Z');
  const fixedClock = () => baseTime;

  it('triggers prospective intention by time threshold', async () => {
    const store = new ProspectiveIntentionStore(':memory:', { clock: fixedClock });

    const intention = await store.createIntention({
      description: 'Run automated backup after 10:30',
      trigger: {
        type: 'time',
        timeThreshold: '2026-09-18T10:30:00.000Z',
      },
    });

    expect(intention.status).toBe('pending');
    expect(intention.isIncognito).toBe(false);

    // Evaluate before threshold: should not trigger
    const beforeTrigger = await store.getPendingTriggeredIntentions({
      currentTime: new Date('2026-09-18T10:15:00.000Z'),
    });
    expect(beforeTrigger.length).toBe(0);

    // Evaluate at/after threshold: should trigger
    const afterTrigger = await store.getPendingTriggeredIntentions({
      currentTime: new Date('2026-09-18T10:35:00.000Z'),
    });
    expect(afterTrigger.length).toBe(1);
    expect(afterTrigger[0].id).toBe(intention.id);

    store.close();
  });

  it('triggers prospective intention by event name', async () => {
    const store = new ProspectiveIntentionStore(':memory:', { clock: fixedClock });

    const intention = await store.createIntention({
      description: 'Run regression tests on git commit',
      trigger: {
        type: 'event',
        eventName: 'git.commit',
      },
    });

    const untriggered = await store.getPendingTriggeredIntentions({
      events: ['session.start', 'user.login'],
    });
    expect(untriggered.length).toBe(0);

    const triggered = await store.getPendingTriggeredIntentions({
      events: ['git.commit'],
    });
    expect(triggered.length).toBe(1);
    expect(triggered[0].id).toBe(intention.id);

    store.close();
  });

  it('triggers prospective intention by context keywords', async () => {
    const store = new ProspectiveIntentionStore(':memory:', { clock: fixedClock });

    const intention = await store.createIntention({
      description: 'Advise on schema migrations when database schema is discussed',
      trigger: {
        type: 'context',
        contextKeywords: ['schema', 'migration'],
      },
    });

    const untriggered = await store.getPendingTriggeredIntentions({
      contextText: 'Working on frontend button colors and css styling',
    });
    expect(untriggered.length).toBe(0);

    const triggered = await store.getPendingTriggeredIntentions({
      contextText: 'We need to perform a database schema migration for v2',
    });
    expect(triggered.length).toBe(1);
    expect(triggered[0].id).toBe(intention.id);

    store.close();
  });

  it('handles completion and cancellation lifecycle', async () => {
    const store = new ProspectiveIntentionStore(':memory:', { clock: fixedClock });

    const intention = await store.createIntention({
      description: 'Temporary intention to complete',
      trigger: { type: 'event', eventName: 'build.done' },
    });

    const success = await store.markCompleted(intention.id);
    expect(success).toBe(true);

    const completed = await store.getIntention(intention.id);
    expect(completed?.status).toBe('completed');
    expect(completed?.completedAt).toBeDefined();

    // Verify it is no longer returned in pending triggers
    const pending = await store.getPendingTriggeredIntentions({
      events: ['build.done'],
    });
    expect(pending.length).toBe(0);

    // Test cancellation
    const intentionToCancel = await store.createIntention({
      description: 'Intention to cancel',
      trigger: { type: 'event', eventName: 'cancel.me' },
    });
    const cancelSuccess = await store.cancelIntention(intentionToCancel.id);
    expect(cancelSuccess).toBe(true);

    const cancelled = await store.getIntention(intentionToCancel.id);
    expect(cancelled?.status).toBe('cancelled');

    store.close();
  });

  it('isolates incognito intentions in ephemeral memory without persisting to SQLite', async () => {
    const store = new ProspectiveIntentionStore(':memory:', { clock: fixedClock });

    const incognito = await store.createIntention({
      description: 'Secret temporary user intention in incognito mode',
      trigger: { type: 'event', eventName: 'incognito.event' },
      isIncognito: true,
    });

    expect(incognito.isIncognito).toBe(true);

    // List without incognito: should not appear
    const persistentList = await store.listIntentions({ includeIncognito: false });
    expect(persistentList.some((i) => i.id === incognito.id)).toBe(false);

    // List with incognito: should appear
    const fullList = await store.listIntentions({ includeIncognito: true });
    expect(fullList.some((i) => i.id === incognito.id)).toBe(true);

    // Clear incognito session
    const cleared = await store.clearIncognitoSession();
    expect(cleared).toBe(1);

    const afterClear = await store.getIntention(incognito.id);
    expect(afterClear).toBeNull();

    store.close();
  });
});
