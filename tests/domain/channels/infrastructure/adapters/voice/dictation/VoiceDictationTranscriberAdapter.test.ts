import { describe, it, expect } from '@jest/globals';

import { VoiceDictationTranscriberAdapter } from '../../../../../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoiceDictationTranscriberAdapter.js';
import { VoiceDictationProviderUnavailableError } from '../../../../../../../src/domain/channels/voice/dictation/VoiceDictationService.js';
import { VOICE_STT_CONFIGURE_HINT } from '../../../../../../../src/contracts/voice/VoicePreferenceContract.js';
import type {
  AudioTranscriptionInput,
  AudioTranscriptionResult,
} from '../../../../../../../src/domain/channels/application/AudioTranscriptionService.js';

function createTranscription(overrides: Partial<AudioTranscriptionResult> = {}) {
  const calls: AudioTranscriptionInput[] = [];
  const service = {
    transcribe: async (input: AudioTranscriptionInput): Promise<AudioTranscriptionResult> => {
      calls.push(input);
      return {
        ok: true,
        text: 'texto transcrito',
        provider: 'whisper.cpp',
        model: 'ggml-base',
        language: 'pt-BR',
        attempts: [],
        error: null,
        ...overrides,
      };
    },
  };
  return { calls, service };
}

const request = {
  audio: new Uint8Array([1, 2, 3, 4]),
  contentType: 'audio/wav',
  languageHint: null,
  prompt: null,
};

describe('VoiceDictationTranscriberAdapter (the port bound to the canonical transcription)', () => {
  it('never reaches for the legacy cascade on its own', async () => {
    const { calls, service } = createTranscription();
    const adapter = new VoiceDictationTranscriberAdapter({ transcription: service });

    await adapter.transcribe(request);

    expect(calls).toHaveLength(1);
    expect(calls[0].allowLegacyCascade).toBe(false);
  });

  it('hands the audio and the content type to the transcription service', async () => {
    const { calls, service } = createTranscription();
    const adapter = new VoiceDictationTranscriberAdapter({ transcription: service });

    await adapter.transcribe(request);

    expect(Buffer.from(calls[0].audio)).toEqual(Buffer.from(request.audio));
    expect(calls[0].mimeType).toBe('audio/wav');
  });

  it('carries the vocabulary of the project to the recognizer', async () => {
    const { calls, service } = createTranscription();
    const adapter = new VoiceDictationTranscriberAdapter({ transcription: service });

    await adapter.transcribe({
      ...request,
      prompt: 'Project vocabulary: Zavorth, whisper.cpp',
    });

    expect(calls[0].prompt).toBe('Project vocabulary: Zavorth, whisper.cpp');
  });

  it('carries the language the provider detected', async () => {
    const { service } = createTranscription({ language: 'pt-BR' });
    const adapter = new VoiceDictationTranscriberAdapter({ transcription: service });

    const transcription = await adapter.transcribe(request);

    expect(transcription.language).toBe('pt-BR');
  });

  it('reports no language when the transcription could not detect one', async () => {
    const { service } = createTranscription({ language: null });
    const adapter = new VoiceDictationTranscriberAdapter({ transcription: service });

    const transcription = await adapter.transcribe(request);

    expect(transcription.language).toBeNull();
  });

  it('carries the provider that listened and the model it used', async () => {
    const { service } = createTranscription();
    const adapter = new VoiceDictationTranscriberAdapter({ transcription: service });

    const transcription = await adapter.transcribe(request);

    expect(transcription.providerId).toBe('whisper.cpp');
    expect(transcription.modelId).toBe('ggml-base');
  });

  it('reports no provider when the transcription could not name one', async () => {
    const { service } = createTranscription({ provider: null, model: null });
    const adapter = new VoiceDictationTranscriberAdapter({ transcription: service });

    const transcription = await adapter.transcribe(request);

    expect(transcription.providerId).toBeNull();
    expect(transcription.modelId).toBeNull();
  });

  it('fails with the recipe when no recognizer could listen', async () => {
    const { service } = createTranscription({
      ok: false,
      text: null,
      provider: null,
      model: null,
      language: null,
      error: 'the local model is not installed',
    });
    const adapter = new VoiceDictationTranscriberAdapter({ transcription: service });

    await expect(adapter.transcribe(request)).rejects.toBeInstanceOf(
      VoiceDictationProviderUnavailableError,
    );
  });

  it('names the missing model and the way out', async () => {
    const { service } = createTranscription({
      ok: false,
      text: null,
      provider: null,
      model: null,
      language: null,
      error: 'the local model is not installed',
    });
    const adapter = new VoiceDictationTranscriberAdapter({ transcription: service });

    await expect(adapter.transcribe(request)).rejects.toThrow(/the local model is not installed/);
    await expect(adapter.transcribe(request)).rejects.toThrow(
      new RegExp(VOICE_STT_CONFIGURE_HINT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
    );
  });

  it('uses the recipe of the owner of the speech preference', async () => {
    const { service } = createTranscription({
      ok: false,
      text: null,
      provider: null,
      model: null,
      language: null,
      error: 'STT is not configured.',
    });
    const adapter = new VoiceDictationTranscriberAdapter({ transcription: service });

    await expect(adapter.transcribe(request)).rejects.toThrow(
      new RegExp(VOICE_STT_CONFIGURE_HINT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
    );
  });

  it('says the recipe once when the transcription already carries it', async () => {
    const { service } = createTranscription({
      ok: false,
      text: null,
      provider: null,
      model: null,
      language: null,
      error: `STT is not configured. ${VOICE_STT_CONFIGURE_HINT}`,
    });
    const adapter = new VoiceDictationTranscriberAdapter({ transcription: service });

    const failure = await adapter.transcribe(request).catch((error: Error) => error);

    const occurrences = failure.message.split(VOICE_STT_CONFIGURE_HINT).length - 1;
    expect(occurrences).toBe(1);
  });

  it('fails when the transcription comes back empty', async () => {
    const { service } = createTranscription({ text: '   ' });
    const adapter = new VoiceDictationTranscriberAdapter({ transcription: service });

    await expect(adapter.transcribe(request)).rejects.toBeInstanceOf(
      VoiceDictationProviderUnavailableError,
    );
  });
});
