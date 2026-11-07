/**
 * Voice dictation transcriber adapter — the port of the dictation core bound
 * to the canonical transcription service.
 *
 * The adapter translates; it never decides. The provider order, the model
 * and the language come from the voice preferences, the preflight and the
 * timeout belong to the transcription service, and the legacy cascade is
 * switched off so the dictation never reaches a provider the operator did
 * not choose.
 */

import { Buffer } from 'node:buffer';

import type {
  VoiceDictationTranscriberPort,
  VoiceDictationTranscription,
  VoiceDictationTranscriptionRequest,
} from '../../../../../../contracts/voice/VoiceDictationContract.js';
import { VOICE_STT_CONFIGURE_HINT } from '../../../../../../contracts/voice/VoicePreferenceContract.js';
import type { AudioTranscriptionService } from '../../../../application/AudioTranscriptionService.js';
import { VoiceDictationProviderUnavailableError } from '../../../../voice/dictation/VoiceDictationService.js';
import { encodePcm16AsWav, isPcmContentType } from './VoicePcmAudio.js';

export type VoiceDictationTranscriberAdapterOptions = {
  transcription: Pick<AudioTranscriptionService, 'transcribe'>;
  /** The surface the transcript belongs to, for the voice metrics. */
  sessionId?: string | null;
};

export class VoiceDictationTranscriberAdapter implements VoiceDictationTranscriberPort {
  private readonly transcription: Pick<AudioTranscriptionService, 'transcribe'>;
  private readonly sessionId: string | null;

  constructor(options: VoiceDictationTranscriberAdapterOptions) {
    this.transcription = options.transcription;
    this.sessionId = options.sessionId ?? null;
  }

  public async transcribe(
    request: VoiceDictationTranscriptionRequest,
  ): Promise<VoiceDictationTranscription> {
    const { audio, mimeType } = this.containerize(request);

    const result = await this.transcription.transcribe({
      audio: Buffer.from(audio),
      mimeType,
      prompt: request.prompt,
      language: request.languageHint,
      sessionId: this.sessionId,
      allowLegacyCascade: false,
    });

    const text = String(result.text || '').trim();
    if (!result.ok || !text) {
      throw this.unavailable(result.error);
    }

    return {
      text,
      language: result.language,
      providerId: result.provider,
      modelId: result.model,
    };
  }

  /**
   * Puts the audio in the shape the recognizer accepts.
   *
   * The host captures raw PCM; the speech services want a container, and they
   * compare the declared MIME type against the bytes they receive. Raw PCM is
   * therefore wrapped in a WAV here — in the adapter that owns the format the
   * recognizer reads — and the declared type travels with the audio.
   */
  private containerize(request: VoiceDictationTranscriptionRequest): {
    audio: Uint8Array;
    mimeType: string;
  } {
    if (!isPcmContentType(request.contentType)) {
      return { audio: request.audio, mimeType: request.contentType || 'audio/wav' };
    }
    return { audio: encodePcm16AsWav(request.audio), mimeType: 'audio/wav' };
  }

  /**
   * The reason no recognizer could listen, with the recipe of the owner of
   * the speech preference. The transcription service already carries that
   * recipe when the failure is a configuration failure, so the message says
   * it once.
   */
  private unavailable(reason: string | null): VoiceDictationProviderUnavailableError {
    const trimmed = String(reason || '').trim() || 'the transcription came back empty.';
    const message = trimmed.includes(VOICE_STT_CONFIGURE_HINT)
      ? `No speech recognizer could listen: ${trimmed}`
      : `No speech recognizer could listen: ${trimmed} ${VOICE_STT_CONFIGURE_HINT}`;
    return new VoiceDictationProviderUnavailableError(message);
  }
}
