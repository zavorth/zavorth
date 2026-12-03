import type { MeetingBrowserPage } from './MeetingBrowserDriver.js';
import type { MeetingProviderProfile } from './MeetingProviderCatalog.js';
import {
  createMeetingBrowserAudioInitScript,
  MEETING_AUDIO_INPUT_SINK,
  meetingBrowserAudioClearScript,
  meetingBrowserAudioHealthScript,
  meetingBrowserAudioStartScript,
  meetingBrowserAudioStopScript,
  meetingBrowserAudioWriteScript,
  type MeetingBrowserAudioHealth,
} from './MeetingBrowserAudioScript.js';

const MAX_AUDIO_CHUNK_BYTES = 512_000;

export class MeetingAudioBridgeError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'MeetingAudioBridgeError';
  }
}

export class CanonicalMeetingBrowserAudioBridge {
  onInput: ((audio: Buffer) => void) | undefined;

  private currentHealth: MeetingBrowserAudioHealth = {
    contextState: 'unavailable',
    captureSources: 0,
    inputFrames: 0,
    inputBytes: 0,
    outputTrackRequests: 0,
    outputTrackLive: false,
    outputFrames: 0,
    droppedOutputFrames: 0,
  };
  private inputSequence = 0;
  private prepared = false;
  private stopped = false;
  private localError: string | undefined;

  constructor(
    private readonly page: MeetingBrowserPage,
    private readonly sessionId: string,
    private readonly options: {
      readonly profile: MeetingProviderProfile;
      readonly meetingUrl: string;
      readonly readinessTimeoutMs?: number;
      readonly sleep?: (timeoutMs: number) => Promise<void>;
    },
  ) {}

  async prepare(): Promise<void> {
    if (this.prepared) return;
    await this.page.exposeFunction(MEETING_AUDIO_INPUT_SINK, (payload) => {
      this.captureInput(payload);
    });
    await this.page.addInitScript(createMeetingBrowserAudioInitScript(
      this.sessionId,
      this.options.profile,
      this.options.meetingUrl,
    ));
    this.prepared = true;
  }

  async start(): Promise<MeetingBrowserAudioHealth> {
    if (!this.prepared) throw new MeetingAudioBridgeError('The browser audio bridge was not prepared before navigation.');
    if (this.stopped) throw new MeetingAudioBridgeError('The browser audio bridge is stopped.');
    this.currentHealth = await this.page.evaluate<MeetingBrowserAudioHealth>(meetingBrowserAudioStartScript());
    const deadline = Date.now() + (this.options.readinessTimeoutMs ?? 10_000);
    for (;;) {
      const failure = this.readinessFailure(this.currentHealth);
      if (!failure) return this.currentHealth;
      if (this.currentHealth.contextState === 'closed' || this.currentHealth.contextState === 'unavailable' ||
        Date.now() >= deadline) {
        throw new MeetingAudioBridgeError(failure);
      }
      await (this.options.sleep || defaultSleep)(100);
      this.currentHealth = await this.refreshHealth();
    }
  }

  health(): MeetingBrowserAudioHealth {
    return withLocalError(this.currentHealth, this.localError);
  }

  async refreshHealth(): Promise<MeetingBrowserAudioHealth> {
    if (this.page.isClosed()) {
      this.localError ||= 'The owned meeting browser page closed.';
      this.currentHealth = {
        ...this.currentHealth,
        contextState: 'closed',
        captureSources: 0,
        outputTrackLive: false,
      };
      return this.health();
    }
    try {
      this.currentHealth = await this.page.evaluate<MeetingBrowserAudioHealth>(meetingBrowserAudioHealthScript());
    } catch (error) {
      this.localError = errorMessage(error);
    }
    return this.health();
  }

  async writeOutput(audio: Buffer, sourceSampleRate = 24_000): Promise<void> {
    this.assertWritableAudio(audio);
    if (!Number.isSafeInteger(sourceSampleRate) || sourceSampleRate < 8_000 || sourceSampleRate > 96_000) {
      throw new MeetingAudioBridgeError('Meeting audio source sample rate must be between 8000 and 96000 Hz.');
    }
    if (this.stopped || this.page.isClosed()) return;
    try {
      this.currentHealth = await this.page.evaluate<MeetingBrowserAudioHealth>(
        meetingBrowserAudioWriteScript(audio.toString('base64'), sourceSampleRate),
      );
    } catch (error) {
      this.localError = errorMessage(error);
      throw new MeetingAudioBridgeError('Could not inject realtime audio into the meeting browser.', { cause: error });
    }
  }

  async clearOutput(): Promise<void> {
    if (this.page.isClosed()) return;
    try {
      await this.page.evaluate<void>(meetingBrowserAudioClearScript());
    } catch (error) {
      this.localError = errorMessage(error);
    }
  }

  async stop(): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    this.onInput = undefined;
    if (this.page.isClosed()) return;
    try {
      await this.page.evaluate<void>(meetingBrowserAudioStopScript());
    } catch (error) {
      this.localError = errorMessage(error);
      throw new MeetingAudioBridgeError('The browser audio bridge did not stop cleanly.', { cause: error });
    } finally {
      this.currentHealth = {
        ...this.currentHealth,
        contextState: 'closed',
        captureSources: 0,
        outputTrackLive: false,
      };
    }
  }

  private captureInput(payload: unknown): void {
    if (this.stopped || !isRecord(payload) || payload.sessionId !== this.sessionId) return;
    if (!Number.isSafeInteger(payload.sequence) || typeof payload.audio !== 'string') {
      this.localError = 'The browser audio bridge emitted an invalid input frame.';
      return;
    }
    const sequence = payload.sequence as number;
    if (sequence <= this.inputSequence) return;
    let audio: Buffer;
    try {
      audio = decodeBase64(payload.audio);
      this.assertWritableAudio(audio);
    } catch (error) {
      this.localError = errorMessage(error);
      return;
    }
    this.inputSequence = sequence;
    this.currentHealth = {
      ...this.currentHealth,
      inputFrames: this.currentHealth.inputFrames + 1,
      inputBytes: this.currentHealth.inputBytes + audio.byteLength,
    };
    try {
      this.onInput?.(audio);
    } catch (error) {
      this.localError = errorMessage(error);
    }
  }

  private readinessFailure(health: MeetingBrowserAudioHealth): string | undefined {
    if (health.contextState !== 'running') {
      return health.lastError || `The meeting browser AudioContext is ${health.contextState}; isolated audio is unavailable.`;
    }
    if (!health.outputTrackLive || health.outputTrackRequests < 1) {
      return 'The meeting provider did not accept an isolated synthetic microphone track. Agent and bidi modes cannot continue.';
    }
    if (health.captureSources < 1) {
      return 'No isolated remote meeting-audio source was observed. Agent and bidi modes cannot continue without loopback-safe input.';
    }
    return undefined;
  }

  private assertWritableAudio(audio: Buffer): void {
    if (!audio.byteLength || audio.byteLength % 2 !== 0 || audio.byteLength > MAX_AUDIO_CHUNK_BYTES) {
      throw new MeetingAudioBridgeError('Meeting audio must be non-empty PCM16 with at most 512000 bytes per frame.');
    }
  }
}

function decodeBase64(value: string): Buffer {
  if (value.length > MAX_AUDIO_CHUNK_BYTES * 2 || !/^[A-Za-z0-9+/]*={0,2}$/u.test(value)) {
    throw new MeetingAudioBridgeError('The browser audio bridge emitted invalid base64 audio.');
  }
  const audio = Buffer.from(value, 'base64');
  if (audio.toString('base64') !== value) {
    throw new MeetingAudioBridgeError('The browser audio bridge emitted non-canonical base64 audio.');
  }
  return audio;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function withLocalError(
  health: MeetingBrowserAudioHealth,
  localError: string | undefined,
): MeetingBrowserAudioHealth {
  return localError ? { ...health, lastError: localError } : health;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function defaultSleep(timeoutMs: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, timeoutMs));
}
