/**
 * The frame channel of one plugin call.
 *
 * The parent writes a request frame and waits for the answer. The channel
 * holds the frames that arrived before the caller asked for them, and wakes
 * the caller when one shows up. A session failure closes the channel instead
 * of leaving the caller waiting.
 */

import type { ProviderPluginResponseFrame } from '../../../../contracts/providers/ProviderPluginProtocolContract.js';
import { ProviderSandboxExecutionError } from './ProviderSandboxPort.js';

export class ProviderPluginFrameChannel {
  private readonly frames: ProviderPluginResponseFrame[] = [];
  private readonly waiters: Array<(frame: ProviderPluginResponseFrame | null) => void> = [];
  private failure: ProviderSandboxExecutionError | null = null;
  private closed = false;

  /** Delivers a frame to the caller, or queues it for the next read. */
  public push(frame: ProviderPluginResponseFrame): void {
    const waiter = this.waiters.shift();
    if (waiter) {
      waiter(frame);
      return;
    }
    this.frames.push(frame);
  }

  /** Fails the channel: every pending read is rejected. */
  public fail(error: ProviderSandboxExecutionError): void {
    this.failure = error;
    this.closed = true;
    const waiters = this.waiters.splice(0, this.waiters.length);
    for (const waiter of waiters) {
      waiter(null);
    }
  }

  /** Waits for the next frame of this call. */
  public async next(): Promise<ProviderPluginResponseFrame> {
    const queued = this.frames.shift();
    if (queued) {
      return queued;
    }
    if (this.failure) {
      throw this.failure;
    }
    if (this.closed) {
      throw new ProviderSandboxExecutionError(
        'session_closed',
        'The provider plugin session ended before answering.',
      );
    }
    return new Promise<ProviderPluginResponseFrame>((resolve, reject) => {
      this.waiters.push((frame) => {
        if (frame) {
          resolve(frame);
          return;
        }
        reject(
          this.failure
            ?? new ProviderSandboxExecutionError(
              'session_closed',
              'The provider plugin session ended before answering.',
            ),
        );
      });
    });
  }
}
