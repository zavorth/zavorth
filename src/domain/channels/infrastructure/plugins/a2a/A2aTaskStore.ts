/**
 * A2aTaskStore — the lifecycle of every A2A task Zavorth owns.
 *
 * Inbound: a peer submits a task; Zavorth transitions it through the spec
 * states while the agent works, and every transition fans out to the live
 * SSE subscribers and the registered push-notification callbacks.
 *
 * Outbound: tasks Zavorth submitted to a peer, tracked by the same store so
 * the operator can inspect both directions from one place.
 *
 * Fail-open on notification delivery (a dead peer webhook must never break
 * the task), fail-closed on transitions (an illegal state jump is a bug and
 * is refused).
 */

import { randomUUID } from 'node:crypto';
import type { A2aTask, A2aTaskState } from './A2aProtocol.js';
import { logger } from '../../../../../logger.js';

export type A2aTaskListener = (task: A2aTask) => void;

export interface A2aPushNotificationConfig {
  taskId?: string;
  url: string;
  token?: string;
}

export interface A2aTaskStoreOptions {
  /** Injectable for deterministic tests. */
  now?: () => Date;
  /** Task id factory (defaults to a UUID v4 — spec-safe opaque id). */
  newTaskId?: () => string;
  maxTrackedTasks?: number;
}

/** The legal state machine (the spec's transitions, enforced). */
const ALLOWED_TRANSITIONS: Record<A2aTaskState, readonly A2aTaskState[]> = {
  submitted: ['working', 'completed', 'failed', 'canceled'],
  working: ['input-required', 'completed', 'failed', 'canceled'],
  'input-required': ['working', 'completed', 'failed', 'canceled'],
  completed: [],
  failed: [],
  canceled: [],
};

export class A2aTaskStore {
  private readonly tasks = new Map<string, A2aTask>();
  private readonly listeners = new Map<string, Set<A2aTaskListener>>();
  private readonly pushConfigs = new Map<string, A2aPushNotificationConfig[]>();
  private readonly now: () => Date;
  private readonly newTaskId: () => string;
  private readonly maxTrackedTasks: number;

  constructor(options: A2aTaskStoreOptions = {}) {
    this.now = options.now ?? (() => new Date());
    this.newTaskId = options.newTaskId ?? (() => randomUUID());
    this.maxTrackedTasks = options.maxTrackedTasks ?? 5_000;
  }

  /** Creates a submitted task for an inbound peer message. */
  public createTask(input: {
    contextId: string;
    callerName: string;
    text: string;
    direction: 'inbound' | 'outbound';
    peerTaskId?: string;
  }): A2aTask {
    const task: A2aTask = {
      id: this.newTaskId(),
      contextId: input.contextId,
      status: {
        state: 'submitted',
        message: {
          role: 'user',
          messageId: `${input.contextId}-origin`,
          parts: [{ kind: 'text', text: input.text }],
          metadata: { callerName: input.callerName },
        },
      },
      ...(input.peerTaskId
        ? { history: [] }
        : {}),
    };
    this.remember(task);
    return task;
  }

  public get(taskId: string): A2aTask | null {
    return this.tasks.get(taskId) ?? null;
  }

  /** Public task listing — ids and states only, never message bodies. */
  public list(): Array<{ id: string; contextId: string; state: A2aTaskState }> {
    return [...this.tasks.values()].map((task) => ({
      id: task.id,
      contextId: task.contextId,
      state: task.status.state,
    }));
  }

  /**
   * Transitions a task. Returns the updated task or null when the task is
   * unknown or the transition is illegal (fail-closed: callers must treat a
   * null as "nothing happened", which keeps the wire honest).
   */
  public transition(
    taskId: string,
    nextState: A2aTaskState,
    patch?: { messageText?: string; artifactText?: string },
  ): A2aTask | null {
    const task = this.tasks.get(taskId);
    if (!task) {
      return null;
    }
    if (!ALLOWED_TRANSITIONS[task.status.state].includes(nextState)) {
      return null;
    }
    const updated: A2aTask = {
      ...task,
      status: {
        ...task.status,
        state: nextState,
        ...(patch?.messageText
          ? {
              message: {
                role: 'agent',
                messageId: `${task.contextId}-${this.now().getTime()}`,
                parts: [{ kind: 'text', text: patch.messageText }],
                metadata: { callerName: task.status.message?.metadata?.callerName },
              },
            }
          : {}),
        ...(patch?.artifactText
          ? {
              artifacts: [
                ...(task.status.artifacts ?? []),
                {
                  artifactId: `${task.contextId}-artifact-${this.now().getTime()}`,
                  name: 'reply',
                  parts: [{ kind: 'text', text: patch.artifactText }],
                },
              ],
            }
          : {}),
      },
    };
    this.tasks.set(taskId, updated);
    this.publish(updated);
    return updated;
  }

  /** Registers a live listener (SSE subscriber). Returns an unsubscribe fn. */
  public subscribe(taskId: string, listener: A2aTaskListener): () => void {
    const set = this.listeners.get(taskId) ?? new Set<A2aTaskListener>();
    set.add(listener);
    this.listeners.set(taskId, set);
    return () => {
      set.delete(listener);
      if (set.size === 0) {
        this.listeners.delete(taskId);
      }
    };
  }

  /** Registers a push webhook for a task's updates. */
  public registerPushConfig(taskId: string, config: A2aPushNotificationConfig): void {
    const list = this.pushConfigs.get(taskId) ?? [];
    list.push(config);
    this.pushConfigs.set(taskId, list);
  }

  public getPushConfigs(taskId: string): A2aPushNotificationConfig[] {
    return [...(this.pushConfigs.get(taskId) ?? [])];
  }

  /** Drops finished listeners so nothing leaks across long sessions. */
  public pruneFinished(): void {
    for (const [taskId, task] of this.tasks) {
      if (task.status.state === 'completed' || task.status.state === 'failed' || task.status.state === 'canceled') {
        this.listeners.delete(taskId);
      }
    }
  }

  public clear(): void {
    this.tasks.clear();
    this.listeners.clear();
    this.pushConfigs.clear();
  }

  public get size(): number {
    return this.tasks.size;
  }

  private remember(task: A2aTask): void {
    if (this.tasks.size >= this.maxTrackedTasks) {
      // Oldest finished task first; the store is a window, not a database.
      for (const [id, candidate] of this.tasks) {
        if (candidate.status.state === 'completed' || candidate.status.state === 'failed' || candidate.status.state === 'canceled') {
          this.tasks.delete(id);
          break;
        }
      }
    }
    this.tasks.set(task.id, task);
  }

  private publish(task: A2aTask): void {
    const set = this.listeners.get(task.id);
    if (set) {
      for (const listener of set) {
        try {
          listener(task);
        } catch (error) { logger.debug('A broken subscriber never breaks the task machine.', error); }
      }
    }
  }
}
