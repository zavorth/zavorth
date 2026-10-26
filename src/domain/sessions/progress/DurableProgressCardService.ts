/**
 * Durable progress card service.
 *
 * Single façade for recording, rehydrating, and streaming background task
 * progress. Every write persists to SQLite first, then broadcasts through
 * the event bus — a reload rehydrates from the store, never from memory.
 * The TaskManager records honest state-machine milestones; nothing here
 * invents progress the runtime did not report.
 */

import {
  DurableProgressCardZod,
  type DurableProgressCard,
  type ProgressCardEvent,
  type ProgressCardEventType,
  type ProgressCardStatus,
  type ProgressStep,
} from '../../execution/domain/DurableProgressCard.js';
import {
  DurableProgressCardSqliteStore,
  createProgressCardId,
} from '../../../shared/infrastructure/storage/DurableProgressCardSqliteStore.js';
import { ProgressCardEventBus } from '../../../shared/runtime/progress/ProgressCardEventBus.js';
import type { TaskStatus } from '../../../contracts/core/TaskContract.js';

export interface DurableProgressCardServiceOptions {
  readonly store?: DurableProgressCardSqliteStore;
  readonly bus?: ProgressCardEventBus;
  readonly now?: () => Date;
}

export interface RecordTaskProgressInput {
  readonly taskId: string;
  readonly sessionId: string;
  readonly userId: string;
  readonly title: string;
  readonly status: ProgressCardStatus;
  readonly plan?: ReadonlyArray<ProgressStep>;
  readonly touchedFiles?: ReadonlyArray<string>;
  readonly executor?: string | null;
}

const TASK_STATUS_TO_CARD_STATUS: Record<TaskStatus, ProgressCardStatus> = {
  pending: 'running',
  parsed: 'running',
  planned: 'running',
  waiting_approval: 'waiting_approval',
  approved: 'running',
  rejected: 'cancelled',
  running: 'running',
  validating: 'running',
  delivery_pending: 'running',
  completed: 'completed',
  failed: 'failed',
  rollback_pending: 'running',
  reverted: 'completed',
  cancelled: 'cancelled',
};

export class DurableProgressCardService {
  private static defaultService: DurableProgressCardService | null = null;

  private readonly store: DurableProgressCardSqliteStore;
  private readonly bus: ProgressCardEventBus;
  private readonly now: () => Date;

  constructor(options: DurableProgressCardServiceOptions = {}) {
    this.store = options.store ?? DurableProgressCardSqliteStore.getDefault();
    this.bus = options.bus ?? ProgressCardEventBus.getDefault();
    this.now = options.now ?? (() => new Date());
  }

  public static getDefault(): DurableProgressCardService {
    if (!this.defaultService) {
      this.defaultService = new DurableProgressCardService();
    }
    return this.defaultService;
  }

  public static mapTaskStatus(taskStatus: TaskStatus): ProgressCardStatus {
    return TASK_STATUS_TO_CARD_STATUS[taskStatus];
  }

  public recordTaskProgress(input: RecordTaskProgressInput): DurableProgressCard {
    const existing = this.store.getByTaskId(input.taskId);
    const timestamp = this.now().toISOString();

    const card: DurableProgressCard = {
      id: existing ? existing.id : createProgressCardId(),
      taskId: input.taskId,
      sessionId: input.sessionId,
      userId: input.userId,
      title: input.title,
      status: input.status,
      ...(input.plan ? { plan: [...input.plan] } : existing ? { plan: existing.plan } : { plan: [] }),
      touchedFiles: input.touchedFiles ? [...input.touchedFiles] : existing ? [...existing.touchedFiles] : [],
      executor: input.executor !== undefined ? input.executor : existing ? existing.executor : null,
      createdAt: existing ? existing.createdAt : timestamp,
      updatedAt: timestamp,
    };

    const parsed = DurableProgressCardZod.safeParse(card);
    if (!parsed.success) {
      throw new Error(
        `Invalid durable progress card: ${parsed.error.issues
          .map((issue: { path: ReadonlyArray<string | number | symbol>; message: string }) =>
            `${String(issue.path.join('.'))}: ${issue.message}`)
          .join('; ')}`,
      );
    }

    this.store.upsert(parsed.data);
    this.bus.emit({
      type: this.resolveEventType(existing, parsed.data.status),
      card: parsed.data,
      emittedAt: timestamp,
    });
    return parsed.data;
  }

  public getCardByTaskId(taskId: string): DurableProgressCard | null {
    return this.store.getByTaskId(taskId);
  }

  public listForSession(sessionId: string, limit: number = 50): DurableProgressCard[] {
    return this.store.listBySession(sessionId, limit);
  }

  public subscribe(listener: (event: ProgressCardEvent) => void): () => void {
    return this.bus.subscribe(listener);
  }

  public buildTaskMilestones(statusesSeen: ReadonlyArray<TaskStatus>): ProgressStep[] {
    const seen = new Set(statusesSeen);
    return [
      { id: 'received', label: 'Request received', done: true },
      { id: 'planned', label: 'Plan ready', done: seen.has('planned') || seen.has('approved') || this.isTerminal(seen) },
      { id: 'executed', label: 'Execution finished', done: this.isTerminal(seen) },
    ];
  }

  private isTerminal(seen: ReadonlySet<TaskStatus>): boolean {
    return seen.has('completed') || seen.has('failed') || seen.has('cancelled') || seen.has('reverted');
  }

  private resolveEventType(existing: DurableProgressCard | null, status: ProgressCardStatus): ProgressCardEventType {
    if (status === 'completed') {
      return 'completed';
    }
    if (status === 'failed') {
      return 'failed';
    }
    return existing ? 'updated' : 'created';
  }
}
