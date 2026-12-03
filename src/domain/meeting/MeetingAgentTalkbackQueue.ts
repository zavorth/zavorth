const MAX_PENDING_QUESTIONS = 32;
const MAX_PENDING_QUESTION_CHARS = 32 * 1024;

/** Batches final STT turns, serializes canonical consults, and aborts on close. */
export class MeetingAgentTalkbackQueue {
  private readonly pending: string[] = [];
  private pendingChars = 0;
  private timer: NodeJS.Timeout | undefined;
  private activeController: AbortController | undefined;
  private active = false;
  private closed = false;

  constructor(private readonly options: {
    readonly debounceMs: number;
    readonly isStopped: () => boolean;
    readonly consult: (question: string, signal: AbortSignal) => Promise<{ readonly text: string }>;
    readonly deliver: (text: string) => void;
    readonly onError: (error: Error) => void;
  }) {}

  enqueue(question: string): void {
    const text = question.trim();
    if (!text || this.shouldStop()) return;
    if ((this.pending.length >= MAX_PENDING_QUESTIONS && this.pendingChars > 0) ||
      this.pendingChars + text.length + 1 > MAX_PENDING_QUESTION_CHARS) {
      this.options.onError(new Error('The Meeting agent consultation queue is full; a transcript turn was not queued.'));
      return;
    }
    this.pending.push(text);
    this.pendingChars += text.length + 1;
    if (this.active) return;
    this.schedule(this.options.debounceMs);
  }

  interrupt(): void {
    if (this.closed) return;
    this.cancelPending(new Error('Meeting participant interrupted the agent response.'));
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.cancelPending(new Error('Meeting realtime participation stopped.'));
  }

  private cancelPending(reason: Error): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    this.pending.length = 0;
    this.pendingChars = 0;
    this.activeController?.abort(reason);
    this.activeController = undefined;
  }

  private schedule(delayMs: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.run();
    }, delayMs);
    this.timer.unref();
  }

  private async run(): Promise<void> {
    if (this.active || this.shouldStop() || this.pending.length === 0) return;
    this.active = true;
    const question = this.pending.splice(0).join('\n');
    this.pendingChars = 0;
    const controller = new AbortController();
    this.activeController = controller;
    try {
      const result = await this.options.consult(question, controller.signal);
      if (!this.shouldStop() && !controller.signal.aborted) {
        const text = result.text.trim();
        if (!text) throw new Error('The canonical agent returned an empty Meeting reply.');
        this.options.deliver(text);
      }
    } catch (error) {
      if (!this.shouldStop() && !controller.signal.aborted) {
        this.options.onError(error instanceof Error ? error : new Error(String(error)));
        this.options.deliver('I hit an error while checking that. Please try again.');
      }
    } finally {
      this.activeController = undefined;
      this.active = false;
      if (!this.shouldStop() && this.pending.length > 0) this.schedule(0);
    }
  }

  private shouldStop(): boolean {
    return this.closed || this.options.isStopped();
  }
}
