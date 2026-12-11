import type {
  ISpeechSynthesisAdapter,
  TtsSynthesizeInput,
  TtsSynthesizeOutput,
  TtsVoiceInfo,
} from '../../channels/infrastructure/adapters/speech/tts/SpeechSynthesisContract.js';

export type EchoVoiceTelemetryInput = {
  surface: string;
  provider: string;
  model?: string | null;
  voiceName?: string | null;
  languageCode?: string | null;
  inputChars: number;
  latencyMs: number;
  mimeType?: string | null;
  outputBytes?: number | null;
  estimatedCostUsd?: number | null;
  fallbackFrom?: string | null;
  requestedBy?: string | null;
  sessionId?: string | null;
  traceId?: string | null;
  error?: string | null;
};

export type EchoVoiceTelemetryRecorder = {
  recordSuccess(input: EchoVoiceTelemetryInput): Promise<void>;
  recordFailure(input: EchoVoiceTelemetryInput): Promise<void>;
};

/**
 * Neutral synthesis seam for Echo surfaces — every ISpeechSynthesisAdapter built
 * from provider config data satisfies it.
 */
export type EchoSpeechSynthesisProvider = ISpeechSynthesisAdapter;

export type EchoSpeechSynthesisRequest = TtsSynthesizeInput;

export type EchoSpeechSynthesisResult = TtsSynthesizeOutput;

export type EchoSpeechSynthesisVoice = TtsVoiceInfo;

export type EchoSpeechCostEstimator = (inputChars: number) => number | null;
