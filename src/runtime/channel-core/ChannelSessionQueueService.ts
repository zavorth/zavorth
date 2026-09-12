type QueueTask<T> = () => Promise<T>;

interface QueueEntry {
  task: () => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
}

export class ChannelSessionQueueService {
  private readonly queues = new Map<string, QueueEntry[]>();
  private readonly runningSessions = new Set<string>();

  public async enqueue<T>(sessionId: string, task: QueueTask<T>): Promise<T> {
    const normalizedSessionId = String(sessionId || '').trim() || 'default-session';

    return new Promise<T>((resolve, reject) => {
      const entry: QueueEntry = {
        task: task as () => Promise<unknown>,
        resolve: resolve as (value: unknown) => void,
        reject,
      };

      const sessionQueue = this.queues.get(normalizedSessionId);
      if (sessionQueue) {
        sessionQueue.push(entry);
      } else {
        this.queues.set(normalizedSessionId, [entry]);
      }

      this.processNext(normalizedSessionId);
    });
  }

  public isSessionActive(sessionId: string): boolean {
    const normalized = String(sessionId || '').trim() || 'default-session';
    return this.runningSessions.has(normalized);
  }

  public getQueueDepth(sessionId: string): number {
    const normalized = String(sessionId || '').trim() || 'default-session';
    return this.queues.get(normalized)?.length ?? 0;
  }

  private processNext(sessionId: string): void {
    if (this.runningSessions.has(sessionId)) {
      return;
    }

    const sessionQueue = this.queues.get(sessionId);
    if (!sessionQueue || sessionQueue.length === 0) {
      this.queues.delete(sessionId);
      this.runningSessions.delete(sessionId);
      return;
    }

    const nextEntry = sessionQueue.shift();
    if (!nextEntry) {
      return;
    }

    this.runningSessions.add(sessionId);

    void Promise.resolve()
      .then(() => nextEntry.task())
      .then((result) => {
        nextEntry.resolve(result);
      })
      .catch((error: unknown) => {
        nextEntry.reject(error);
      })
      .finally(() => {
        this.runningSessions.delete(sessionId);
        this.processNext(sessionId);
      });
  }
}
