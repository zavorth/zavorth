import { errorMessage } from '../../../utils/errorLike.js';
import type {
  EchoSpeechCostEstimator,
  EchoSpeechSynthesisProvider,
  EchoVoiceTelemetryInput,
  EchoVoiceTelemetryRecorder,
} from '../domain/SpeechSynthesisPorts.js';

export const DEFAULT_ECHO_TTS_MODEL = 'gemini-2.5-flash';

export type EchoSpeechSynthesisInput = {
  text: string;
  surface?: string;
  requestedBy?: string;
  sessionId?: string;
  model?: string;
  voiceName?: string;
  languageCode?: string;
};

export type EchoSpeechSynthesisSuccess = {
  ok: true;
  audio: Buffer;
  mimeType: string;
  model: string | null;
  voiceName: string | null;
  languageCode: string | null;
  latencyMs: number;
  outputBytes: number;
  traceId: string;
};

export type EchoSpeechSynthesisFailure = {
  ok: false;
  statusCode: number;
  error: string;
  traceId: string;
};

type EchoSpeechSynthesisRuntime = {
  voiceTelemetry?: EchoVoiceTelemetryRecorder;
  speechSynthesisAdapter?: EchoSpeechSynthesisProvider;
  costEstimator?: EchoSpeechCostEstimator;
};

const NOOP_VOICE_TELEMETRY: EchoVoiceTelemetryRecorder = {
  async recordSuccess() {
    // Observability is optional at this application boundary.
  },
  async recordFailure() {
    // Observability is optional at this application boundary.
  },
};

const UNAVAILABLE_VOICE_PROVIDER: EchoSpeechSynthesisProvider = {
  providerId: 'unavailable',
  transport: 'in-process',
  modelId: null,
  defaultVoiceId: null,
  isAvailable() {
    return false;
  },
  listVoices() {
    return [];
  },
  async synthesize() {
    throw new Error('Speech synthesis is not configured on this host.');
  },
};

/**
 * Shared speech synthesis pipeline for Echo surfaces.
 * Built on the neutral ISpeechSynthesisAdapter contract, it keeps zavorthControl,
 * agent and IoT surfaces on the same telemetry and failure semantics.
 */
export class SpeechSynthesisService {
  private readonly voiceTelemetry: EchoVoiceTelemetryRecorder;
  private readonly speechSynthesisAdapter: EchoSpeechSynthesisProvider;
  private readonly costEstimator: EchoSpeechCostEstimator;

  constructor(runtime: EchoSpeechSynthesisRuntime = {}) {
    this.voiceTelemetry = runtime.voiceTelemetry || NOOP_VOICE_TELEMETRY;
    this.speechSynthesisAdapter = runtime.speechSynthesisAdapter || UNAVAILABLE_VOICE_PROVIDER;
    this.costEstimator = runtime.costEstimator || (() => null);
  }

  public async synthesize(
    input: EchoSpeechSynthesisInput,
  ): Promise<EchoSpeechSynthesisSuccess | EchoSpeechSynthesisFailure> {
    const cleanText = String(input.text || '').trim();
    const surface = this.text(input.surface, 'zavorthControl');
    const requestedBy = this.text(input.requestedBy, `${surface}-tts`);
    const sessionId = this.optionalText(input.sessionId);
    const traceId = `voice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const requestedModel = this.optionalText(input.model) || DEFAULT_ECHO_TTS_MODEL;
    const requestedVoiceName = this.optionalText(input.voiceName);
    const requestedLanguageCode = this.optionalText(input.languageCode);

    if (!cleanText) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Field "input" is required.',
        traceId,
      };
    }

    if (!this.speechSynthesisAdapter.isAvailable()) {
      await this.recordVoiceFailure({
        traceId,
        surface,
        provider: this.speechSynthesisAdapter.providerId,
        model: requestedModel,
        voiceName: requestedVoiceName,
        languageCode: requestedLanguageCode,
        inputChars: cleanText.length,
        latencyMs: 0,
        requestedBy,
        sessionId,
        error: 'Speech synthesis is not configured on this host.',
      });
      return {
        ok: false,
        statusCode: 503,
        error: 'Speech synthesis is not configured on this host.',
        traceId,
      };
    }

    const startedAt = Date.now();
    try {
      const output = await this.speechSynthesisAdapter.synthesize({
        text: cleanText,
        voiceId: requestedVoiceName,
        language: requestedLanguageCode,
        modelId: requestedModel,
      });
      if (!output?.audio || output.audio.length === 0) {
        await this.recordVoiceFailure({
          traceId,
          surface,
          provider: this.speechSynthesisAdapter.providerId,
          model: requestedModel,
          voiceName: requestedVoiceName,
          languageCode: requestedLanguageCode,
          inputChars: cleanText.length,
          latencyMs: Date.now() - startedAt,
          requestedBy,
          sessionId,
          error: 'Speech synthesis did not return usable audio.',
        });
        return {
          ok: false,
          statusCode: 502,
          error: 'Speech synthesis did not return usable audio.',
          traceId,
        };
      }

      const model = output.providerEvidence?.modelId || requestedModel;
      const voiceName = requestedVoiceName || this.speechSynthesisAdapter.defaultVoiceId;
      const languageCode = requestedLanguageCode;
      const latencyMs = Date.now() - startedAt;
      await this.recordVoiceSuccess({
        traceId,
        surface,
        provider: this.speechSynthesisAdapter.providerId,
        model,
        voiceName,
        languageCode,
        inputChars: cleanText.length,
        latencyMs,
        mimeType: output.contentType,
        outputBytes: output.audio.length,
        estimatedCostUsd: this.costEstimator(cleanText.length),
        requestedBy,
        sessionId,
      });
      return {
        ok: true,
        audio: output.audio,
        mimeType: output.contentType,
        model,
        voiceName,
        languageCode,
        latencyMs,
        outputBytes: output.audio.length,
        traceId,
      };
    } catch (error: unknown) {
      await this.recordVoiceFailure({
        traceId,
        surface,
        provider: this.speechSynthesisAdapter.providerId,
        model: requestedModel,
        voiceName: requestedVoiceName,
        languageCode: requestedLanguageCode,
        inputChars: cleanText.length,
        latencyMs: Date.now() - startedAt,
        requestedBy,
        sessionId,
        error: String(errorMessage(error) || 'Failed to synthesize audio.'),
      });
      return {
        ok: false,
        statusCode: 502,
        error: errorMessage(error, 'Failed to synthesize audio.'),
        traceId,
      };
    }
  }

  private async recordVoiceSuccess(input: EchoVoiceTelemetryInput): Promise<void> {
    await this.voiceTelemetry.recordSuccess(input);
  }

  private async recordVoiceFailure(input: EchoVoiceTelemetryInput): Promise<void> {
    await this.voiceTelemetry.recordFailure(input);
  }

  private text(value: string | undefined, fallback: string): string {
    const normalized = this.optionalText(value);
    return normalized || fallback;
  }

  private optionalText(value: string | undefined): string | null {
    const normalized = String(value || '').trim();
    return normalized.length > 0 ? normalized : null;
  }
}
