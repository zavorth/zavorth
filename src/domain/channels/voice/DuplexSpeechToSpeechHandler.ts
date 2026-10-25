/**
 * Speech-to-speech duplex handler — one audio turn in, one audio reply out.
 *
 * When the operator enables S2S, the duplex session can route an utterance
 * directly to a speech-to-speech engine, skipping the STT → LLM → TTS
 * assembly line. The reply audio is attached to the session snapshot so the
 * client plays it like any TTS payload. Every failure degrades honestly to
 * the classic path — S2S never blocks voice.
 */

import {
  emptySpeechToSpeechResult,
  type SpeechToSpeechInput,
  type SpeechToSpeechProvider,
  type SpeechToSpeechResult,
} from './SpeechToSpeechProvider.js';
import type { LocalSpeechToSpeechAdapter } from './LocalSpeechToSpeechAdapter.js';
import { recordVoiceMetric } from './VoiceMetricsService.js';

export const S2S_DUPLEX_HANDLER_VERSION = 's2s-duplex-handler/v1' as const;

export type DuplexS2sTurnInput = {
  sessionId: string;
  surface: string;
  /** User utterance audio (WAV/PCM container the provider accepts). */
  audio: Buffer;
  mimeType: string;
  language?: string | null;
  signal?: AbortSignal;
};

export type DuplexS2sTurnResult = {
  ok: boolean;
  /** Spoken reply audio for direct playback (base64 for the snapshot). */
  replyAudioBase64: string | null;
  replyMimeType: string;
  /** Best-effort transcripts for receipts/history when the engine provides them. */
  replyTranscript: string | null;
  inputTranscript: string | null;
  latencyMs: number;
  error: string | null;
  /** Which path should run next: s2s succeeded, or fall back to classic. */
  fallback: 'classic' | 'handled';
};

export type DuplexS2sHandlerDeps = {
  provider: SpeechToSpeechProvider | LocalSpeechToSpeechAdapter;
};

export function createDuplexSpeechToSpeechHandler(
  deps: DuplexS2sHandlerDeps,
): (input: DuplexS2sTurnInput) => Promise<DuplexS2sTurnResult> {
  return async (input: DuplexS2sTurnInput): Promise<DuplexS2sTurnResult> => {
    const t0 = Date.now();
    const provider = deps.provider;

    if (!provider.isConfigured()) {
      recordVoiceMetric({
        kind: 'duplex',
        ok: false,
        code: 's2s_not_configured',
        message: 'Speech-to-speech provider is not configured; classic path runs.',
        surface: input.surface,
        source: 's2s',
      });
      return {
        ok: false,
        replyAudioBase64: null,
        replyMimeType: 'audio/wav',
        replyTranscript: null,
        inputTranscript: null,
        latencyMs: Date.now() - t0,
        error: 's2s_not_configured',
        fallback: 'classic',
      };
    }

    const s2sInput: SpeechToSpeechInput = {
      audio: input.audio,
      mimeType: input.mimeType,
      language: input.language || null,
      sessionId: input.sessionId,
      signal: input.signal,
    };

    let result: SpeechToSpeechResult;
    try {
      result = await provider.synthesizeReply(s2sInput);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      result = emptySpeechToSpeechResult(provider.id, `Speech-to-speech engine threw: ${message}`, Date.now() - t0);
    }

    const aborted = input.signal?.aborted === true;
    recordVoiceMetric({
      kind: 'duplex',
      ok: result.ok && !aborted,
      code: aborted ? 's2s_aborted_barge_in' : result.ok ? 's2s_turn_ok' : 's2s_turn_failed',
      message: result.error || undefined,
      surface: input.surface,
      latencyMs: result.latencyMs,
      source: 's2s',
    });

    if (!result.ok || !result.replyAudio) {
      return {
        ok: false,
        replyAudioBase64: null,
        replyMimeType: result.replyMimeType,
        replyTranscript: null,
        inputTranscript: null,
        latencyMs: result.latencyMs,
        error: aborted ? 's2s_aborted_barge_in' : (result.error || 's2s_failed'),
        fallback: aborted ? 'classic' : 'classic',
      };
    }

    return {
      ok: true,
      replyAudioBase64: result.replyAudio.toString('base64'),
      replyMimeType: result.replyMimeType,
      replyTranscript: result.replyTranscript,
      inputTranscript: result.inputTranscript,
      latencyMs: result.latencyMs,
      error: null,
      fallback: 'handled',
    };
  };
}
