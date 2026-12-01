import type { CanonicalMeetingBrowserAudioBridge } from './MeetingBrowserAudioBridge.js';

const MAX_PENDING_OUTPUT_MS = 120_000;
const MAX_PENDING_OUTPUT_FRAMES = 6_000;
const MAX_OUTPUT_WRITE_MS = 500;

/** Serializes browser writes and fences stale queued audio across interruption. */
export class MeetingRealtimeOutputPump {
  private outputChain: Promise<void> = Promise.resolve();
  private pendingBytes = 0;
  private pendingFrames = 0;
  private generation = 0;
  private stopped = false;

  constructor(
    private readonly bridge: CanonicalMeetingBrowserAudioBridge,
    private readonly onFailure: (error: Error) => void,
  ) {}

  enqueue(audio: Buffer, sampleRate = 24_000): void {
    if (this.stopped || !audio.byteLength || audio.byteLength % 2 !== 0 ||
      !Number.isSafeInteger(sampleRate) || sampleRate < 8_000 || sampleRate > 96_000) {
      this.fail(new Error('Meeting realtime output must be non-empty PCM16 with a supported sample rate.'));
      return;
    }
    const writeBytes = sampleRate * 2 * MAX_OUTPUT_WRITE_MS / 1_000;
    const generation = this.generation;
    for (let offset = 0; offset < audio.byteLength; offset += writeBytes) {
      const chunk = audio.subarray(offset, Math.min(offset + writeBytes, audio.byteLength));
      const maximumPendingBytes = sampleRate * 2 * MAX_PENDING_OUTPUT_MS / 1_000;
      if (this.pendingBytes + chunk.byteLength > maximumPendingBytes || this.pendingFrames >= MAX_PENDING_OUTPUT_FRAMES) {
        this.fail(new Error('Meeting realtime output exceeded the bounded 120-second/6000-frame browser-audio queue.'));
        return;
      }
      this.pendingBytes += chunk.byteLength;
      this.pendingFrames += 1;
      this.outputChain = this.outputChain.then(async () => {
        try {
          if (!this.stopped && generation === this.generation) {
            await this.bridge.writeOutput(chunk, sampleRate);
          }
        } finally {
          this.pendingBytes = Math.max(0, this.pendingBytes - chunk.byteLength);
          this.pendingFrames = Math.max(0, this.pendingFrames - 1);
        }
      }).catch((error: unknown) => {
        this.fail(error instanceof Error ? error : new Error(String(error)));
      });
    }
  }

  clear(): void {
    if (this.stopped) return;
    this.generation += 1;
    this.outputChain = this.outputChain.then(async () => {
      if (!this.stopped) await this.bridge.clearOutput();
    }).catch((error: unknown) => {
      this.fail(error instanceof Error ? error : new Error(String(error)));
    });
  }

  stop(): void {
    this.stopped = true;
    this.generation += 1;
  }

  async drain(): Promise<void> {
    await this.outputChain;
  }

  private fail(error: Error): void {
    if (this.stopped) return;
    this.stopped = true;
    this.generation += 1;
    this.onFailure(error);
  }
}
