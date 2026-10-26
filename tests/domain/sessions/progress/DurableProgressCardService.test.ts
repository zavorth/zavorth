/**
 * Durable progress card behavior contracts (Fase 11.5).
 *
 * A background task progress card must survive a reload: the SQLite store
 * is the source of truth, the event bus only fans live updates out. The
 * TaskManager mapping must stay honest — statuses map 1:1, milestones
 * reflect the real state machine, and the projection renders through the
 * affordance engine on every channel (rule 18).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DurableProgressCardSqliteStore } from '../../../../src/shared/infrastructure/storage/DurableProgressCardSqliteStore.js';
import { ProgressCardEventBus } from '../../../../src/shared/runtime/progress/ProgressCardEventBus.js';
import { DurableProgressCardService } from '../../../../src/domain/sessions/progress/DurableProgressCardService.js';
import {
  DurableProgressCardZod,
  type DurableProgressCard,
  type ProgressCardEvent,
} from '../../../../src/domain/execution/domain/DurableProgressCard.js';
import { projectProgressCardForChannel } from '../../../../src/domain/surface/application/surface-projection/projectProgressCard.js';

const CHANNELS = [
  'telegram', 'discord', 'whatsapp', 'signal', 'imessage',
  'cli', 'web', 'desktop', 'slack', 'teams', 'email', 'instagram', 'plain',
] as const;

function makeService(): { service: DurableProgressCardService; cleanup: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'progress-cards-'));
  const store = new DurableProgressCardSqliteStore({ dbPath: path.join(dir, 'cards.db') });
  const fixedNow = new Date('2026-09-28T10:00:00.000Z');
  const service = new DurableProgressCardService({
    store,
    bus: new ProgressCardEventBus(),
    now: () => fixedNow,
  });
  return { service, cleanup: () => store.close() };
}

describe('DurableProgressCard contracts (F11.5)', () => {
  it('rejects an invalid card at the contract level', () => {
    expect(
      DurableProgressCardZod.safeParse({ id: '', taskId: 't1' }).success,
    ).toBe(false);
  });

  it('maps every TaskStatus to an honest card status', () => {
    expect(DurableProgressCardService.mapTaskStatus('running')).toBe('running');
    expect(DurableProgressCardService.mapTaskStatus('waiting_approval')).toBe('waiting_approval');
    expect(DurableProgressCardService.mapTaskStatus('completed')).toBe('completed');
    expect(DurableProgressCardService.mapTaskStatus('failed')).toBe('failed');
    expect(DurableProgressCardService.mapTaskStatus('cancelled')).toBe('cancelled');
    expect(DurableProgressCardService.mapTaskStatus('pending')).toBe('running');
  });

  it('records a card, persists it, and rehydrates the exact state', () => {
    const { service, cleanup } = makeService();
    try {
      const card = service.recordTaskProgress({
        taskId: 'task-1',
        sessionId: 'chat-42',
        userId: 'user-42',
        title: 'Research the local AI market',
        status: 'running',
        plan: [
          { id: 'received', label: 'Request received', done: true },
          { id: 'planned', label: 'Plan ready', done: false },
        ],
        touchedFiles: ['docs/briefing.md'],
        executor: 'web_research',
      });
      expect(card.status).toBe('running');

      const rehydrated = service.getCardByTaskId('task-1');
      expect(rehydrated).not.toBeNull();
      expect(rehydrated?.title).toBe('Research the local AI market');
      expect(rehydrated?.plan).toHaveLength(2);
      expect(rehydrated?.plan[0].done).toBe(true);
      expect(rehydrated?.touchedFiles).toEqual(['docs/briefing.md']);
    } finally {
      cleanup();
    }
  });

  it('rehydrates across service instances from the same SQLite file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'progress-cards-'));
    const dbPath = path.join(dir, 'cards.db');
    const first = new DurableProgressCardService({
      store: new DurableProgressCardSqliteStore({ dbPath }),
      bus: new ProgressCardEventBus(),
    });
    first.recordTaskProgress({
      taskId: 'task-durable',
      sessionId: 'chat-42',
      userId: 'user-42',
      title: 'Long background workflow',
      status: 'running',
    });

    const second = new DurableProgressCardService({
      store: new DurableProgressCardSqliteStore({ dbPath }),
      bus: new ProgressCardEventBus(),
    });
    const rehydrated = second.getCardByTaskId('task-durable');
    expect(rehydrated?.title).toBe('Long background workflow');
    expect(rehydrated?.status).toBe('running');
  });

  it('updates keep the same card id and emit progressed event types', () => {
    const { service, cleanup } = makeService();
    try {
      const events: ProgressCardEvent[] = [];
      const unsubscribe = service.subscribe((event) => events.push(event));

      const created = service.recordTaskProgress({
        taskId: 'task-2',
        sessionId: 'chat-42',
        userId: 'user-42',
        title: 'Send weekly report',
        status: 'running',
      });
      const updated = service.recordTaskProgress({
        taskId: 'task-2',
        sessionId: 'chat-42',
        userId: 'user-42',
        title: 'Send weekly report',
        status: 'completed',
      });

      expect(updated.id).toBe(created.id);
      expect(updated.createdAt).toBe(created.createdAt);
      expect(events.map((event) => event.type)).toEqual(['created', 'completed']);
      unsubscribe();
      expect(events).toHaveLength(2);
    } finally {
      cleanup();
    }
  });

  it('listForSession returns cards newest first for rehydration', () => {
    const { service, cleanup } = makeService();
    try {
      service.recordTaskProgress({
        taskId: 'task-a',
        sessionId: 'chat-7',
        userId: 'user-42',
        title: 'First',
        status: 'running',
      });
      service.recordTaskProgress({
        taskId: 'task-b',
        sessionId: 'chat-7',
        userId: 'user-42',
        title: 'Second',
        status: 'running',
      });
      const cards = service.listForSession('chat-7');
      expect(cards).toHaveLength(2);
      expect(cards[0].taskId).toBe('task-b');
    } finally {
      cleanup();
    }
  });

  it('milestones derive honestly from the task state machine', () => {
    const { service, cleanup } = makeService();
    try {
      const early = service.buildTaskMilestones(['pending', 'parsed']);
      expect(early[0].done).toBe(true);
      expect(early[1].done).toBe(false);
      expect(early[2].done).toBe(false);

      const late = service.buildTaskMilestones(['pending', 'planned', 'running', 'completed']);
      expect(late[1].done).toBe(true);
      expect(late[2].done).toBe(true);
    } finally {
      cleanup();
    }
  });

  it('projects through the affordance engine on every channel (rule 18)', () => {
    const { service, cleanup } = makeService();
    try {
      const card: DurableProgressCard = service.recordTaskProgress({
        taskId: 'task-proj',
        sessionId: 'chat-42',
        userId: 'user-42',
        title: 'Compose the market briefing',
        status: 'running',
        plan: [
          { id: 'received', label: 'Request received', done: true },
          { id: 'planned', label: 'Plan ready', done: true },
          { id: 'executed', label: 'Execution finished', done: false },
        ],
        touchedFiles: ['docs/briefing.md'],
      });

      for (const channel of CHANNELS) {
        const projection = projectProgressCardForChannel(card, channel);
        expect(projection.text).toContain('Compose the market briefing');
        expect(projection.text).toContain('[x] Request received');
        expect(projection.text).toContain('[ ] Execution finished');
        expect(projection.text).toContain('docs/briefing.md');
      }
    } finally {
      cleanup();
    }
  });

  it('bus delivers events to every subscriber without cross-failure', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'progress-cards-'));
    const bus = new ProgressCardEventBus();
    const service = new DurableProgressCardService({
      store: new DurableProgressCardSqliteStore({ dbPath: path.join(dir, 'cards.db') }),
      bus,
      now: () => new Date('2026-09-28T10:00:00.000Z'),
    });
    const received: string[] = [];
    bus.subscribe(() => {
      throw new Error('listener one explodes');
    });
    bus.subscribe((event) => received.push(event.type));

    service.recordTaskProgress({
      taskId: 'task-bus',
      sessionId: 'chat-42',
      userId: 'user-42',
      title: 'Fanout check',
      status: 'running',
    });

    expect(received).toEqual(['created']);
  });

  it('subscriberCount reflects live subscriptions', () => {
    const bus = new ProgressCardEventBus();
    const unsubscribe = bus.subscribe(() => undefined);
    expect(bus.subscriberCount).toBe(1);
    unsubscribe();
    expect(bus.subscriberCount).toBe(0);
  });
});
