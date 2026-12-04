/**
 * Speech-to-speech provider contract — one audio turn in, one audio reply out.
 *
 * Any engine that can answer with audio directly (local Moshi-style models,
 * OpenAI Realtime-compatible endpoints, custom bridges) implements this
 * contract and plugs into the duplex session without touching STT, the LLM
 * loop or TTS. Providers are optional, user-configured, never forced.
 */

import { CONTRACTS } from '../../../contracts/registry.js';
export const SPEECH_TO_SPEECH_CONTRACT_VERSION = CONTRACTS.SPEECH_TO_SPEECH;

export type SpeechToSpeechInput = {
  /** User utterance audio (WAV or provider-native container). */
  audio: Buffer;
  mimeType: string;
  /** Hint only — providers may ignore language and stay multilingual. */
  language?: string | null;
  sessionId: string;
  /** Abort when the user barges in mid-synthesis. */
  signal?: AbortSignal;
};

export type SpeechToSpeechResult = {
  ok: boolean;
  /** Spoken reply audio for direct playback. */
  replyAudio: Buffer | null;
  replyMimeType: string;
  /** Optional transcript of the reply (for receipts/history when available). */
  replyTranscript: string | null;
  /** Optional transcript of what the user said (for receipts when available). */
  inputTranscript: string | null;
  provider: string;
  model: string | null;
  latencyMs: number;
  error: string | null;
};

export type SpeechToSpeechProvider = {
  readonly id: string;
  readonly label: string;
  /** Honest probe — is this provider configured on this machine? */
  isConfigured(): boolean;
  synthesizeReply(input: SpeechToSpeechInput): Promise<SpeechToSpeechResult>;
};

export function emptySpeechToSpeechResult(
  provider: string,
  error: string | null,
  latencyMs = 0,
): SpeechToSpeechResult {
  return {
    ok: false,
    replyAudio: null,
    replyMimeType: 'audio/wav',
    replyTranscript: null,
    inputTranscript: null,
    provider,
    model: null,
    latencyMs,
    error,
  };
}
