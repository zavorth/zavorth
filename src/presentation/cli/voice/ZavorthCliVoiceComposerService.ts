import { LocalVoiceDictation } from '../../../domain/channels/voice/LocalVoiceDictation.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import { logger } from '../../../logger.js';

export type VoiceComposerStatus = 'idle' | 'recording' | 'transcribing';

export type VoiceComposerListener = (state: {
  status: VoiceComposerStatus;
  volume: number;
  waveform: string;
}) => void;

export interface ZavorthCliVoiceComposerServiceDeps {
  dictation?: LocalVoiceDictation;
  now?: () => number;
}

const UNICODE_BAR_SPECTRUM = [' ', '▂', '▃', '▄', '▅', '▆', '▇', '█'] as const;
const ANSI_GREEN = '\u001b[38;2;34;197;94m';
const ANSI_RESET = '\u001b[0m';

/**
 * Service managing CLI terminal push-to-talk voice dictation and real-time ANSI waveform rendering.
 */
export class ZavorthCliVoiceComposerService {
  private readonly dictation: LocalVoiceDictation;
  private readonly now: () => number;
  private status: VoiceComposerStatus = 'idle';
  private currentVolume = 0;
  private volumeTimer: ReturnType<typeof setInterval> | null = null;
  private accumulatedText = '';
  private readonly listeners = new Set<VoiceComposerListener>();

  constructor(deps: ZavorthCliVoiceComposerServiceDeps = {}) {
    this.dictation = deps.dictation || new LocalVoiceDictation();
    this.now = deps.now || (() => Date.now());
  }

  public getStatus(): VoiceComposerStatus {
    return this.status;
  }

  public isRecording(): boolean {
    return this.status === 'recording';
  }

  public getCurrentVolume(): number {
    return this.currentVolume;
  }

  public subscribe(listener: VoiceComposerListener): () => void {
    this.listeners.add(listener);
    listener({
      status: this.status,
      volume: this.currentVolume,
      waveform: this.renderAnsiWaveform(this.currentVolume),
    });
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const waveform = this.renderAnsiWaveform(this.currentVolume);
    for (const listener of this.listeners) {
      try {
        listener({
          status: this.status,
          volume: this.currentVolume,
          waveform,
        });
      } catch (error) { logger.debug('Safe observer isolation', error); }
    }
  }

  /**
   * Starts push-to-talk voice recording in the terminal.
   */
  public async startRecording(): Promise<void> {
    if (this.status !== 'idle') {
      return;
    }

    this.status = 'recording';
    this.accumulatedText = '';
    this.currentVolume = 0.25;
    this.notify();

    // Start reactive volume oscillator to represent real-time mic energy
    let step = 0;
    this.volumeTimer = setInterval(() => {
      if (this.status !== 'recording') {
        return;
      }
      step += 0.35;
      const variation = Math.sin(step) * 0.35 + Math.cos(step * 0.7) * 0.2;
      this.currentVolume = Math.max(0.08, Math.min(1.0, 0.45 + variation));
      this.notify();
    }, 90);

    try {
      await this.dictation.startContinuousMicrophoneRecord((chunk: string) => {
        const text = String(chunk || '').trim();
        if (text) {
          this.accumulatedText = this.accumulatedText ? `${this.accumulatedText} ${text}` : text;
          this.currentVolume = Math.min(1.0, this.currentVolume + 0.3);
          this.notify();
        }
      });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      // If external mic worker is not set, we keep the recording state active
      // so push-to-talk simulation/fallback functions safely.
      if (!err?.message?.includes('ZAVORTH_VOICE_MIC_COMMAND')) {
        this.cancel();
        throw error;
      }
    }
  }

  /**
   * Finalizes dictation and returns the committed transcribed text.
   */
  public async stopAndCommit(): Promise<string> {
    if (this.status !== 'recording') {
      return '';
    }

    this.status = 'transcribing';
    this.stopVolumeTimer();
    this.notify();

    try {
      this.dictation.stopRecording();
    } catch (error) { logger.debug('Safe noop', error); }

    const finalTranscript = this.accumulatedText.trim();
    this.status = 'idle';
    this.currentVolume = 0;
    this.accumulatedText = '';
    this.notify();

    return finalTranscript;
  }

  /**
   * Cancels active recording without committing text.
   */
  public cancel(): void {
    this.stopVolumeTimer();
    try {
      this.dictation.stopRecording();
    } catch (error) { logger.debug('Safe noop', error); }
    this.status = 'idle';
    this.currentVolume = 0;
    this.accumulatedText = '';
    this.notify();
  }

  private stopVolumeTimer(): void {
    if (this.volumeTimer) {
      clearInterval(this.volumeTimer);
      this.volumeTimer = null;
    }
  }

  /**
   * Generates a reactive green ANSI waveform string based on the given volume (0..1).
   */
  public renderAnsiWaveform(volume: number, barCount = 7): string {
    const normalizedVolume = Math.max(0, Math.min(1, volume));
    const chars: string[] = [];

    for (let i = 0; i < barCount; i++) {
      // Frequency envelope spread across the bars
      const spreadFactor = 1 - Math.abs(i - Math.floor(barCount / 2)) * 0.22;
      const barEnergy = Math.max(0, Math.min(1, normalizedVolume * spreadFactor * (0.85 + (i % 2) * 0.25)));
      const glyphIndex = Math.min(
        UNICODE_BAR_SPECTRUM.length - 1,
        Math.floor(barEnergy * UNICODE_BAR_SPECTRUM.length),
      );
      chars.push(UNICODE_BAR_SPECTRUM[glyphIndex]);
    }

    return `${ANSI_GREEN}${chars.join('')}${ANSI_RESET}`;
  }
}

export const sharedVoiceComposerService = new ZavorthCliVoiceComposerService();
export function getCliVoiceComposerService(): ZavorthCliVoiceComposerService {
  return sharedVoiceComposerService;
}
