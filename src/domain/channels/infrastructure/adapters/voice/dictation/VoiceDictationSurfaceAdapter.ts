/**
 * Voice dictation surface adapter — the port of the dictation core bound to
 * whatever draws the dictation.
 *
 * The core says what is happening; the host decides how that looks. The
 * adapter emits a phase to a sink — an island window, a terminal line, a
 * no-op — and never opens a window itself.
 *
 * A sink that fails does not take the dictation down. Whoever draws is an
 * accessory; whoever transcribes and delivers is not. Failures are counted
 * instead of thrown, so the host can report them without the core caring.
 */

import type {
  VoiceDictationSurfacePort,
} from '../../../../../../contracts/voice/VoiceDictationContract.js';

export type VoiceDictationSurfacePhase = 'listening' | 'waveform' | 'transcript' | 'result';

export type VoiceDictationSurfaceEvent =
  | { phase: 'listening' }
  | { phase: 'waveform'; energy: number }
  | { phase: 'transcript'; text: string }
  | { phase: 'result'; summary: string };

/** Where the phases go. The host owns the implementation. */
export type VoiceDictationSurfaceSink = {
  emit: (event: VoiceDictationSurfaceEvent) => void | Promise<void>;
};

export type VoiceDictationSurfaceAdapterOptions = {
  sink: VoiceDictationSurfaceSink;
};

export class VoiceDictationSurfaceAdapter implements VoiceDictationSurfacePort {
  private readonly sink: VoiceDictationSurfaceSink;
  private failures = 0;

  constructor(options: VoiceDictationSurfaceAdapterOptions) {
    this.sink = options.sink;
  }

  /** How many times the sink refused to draw. */
  public get failed(): number {
    return this.failures;
  }

  public async showListening(): Promise<void> {
    await this.emit({ phase: 'listening' });
  }

  public async showWaveform(energy: number): Promise<void> {
    await this.emit({ phase: 'waveform', energy });
  }

  public async showTranscript(text: string): Promise<void> {
    await this.emit({ phase: 'transcript', text });
  }

  public async showResult(summary: string): Promise<void> {
    await this.emit({ phase: 'result', summary });
  }

  private async emit(event: VoiceDictationSurfaceEvent): Promise<void> {
    try {
      await this.sink.emit(event);
    } catch {
      this.failures += 1;
    }
  }
}
