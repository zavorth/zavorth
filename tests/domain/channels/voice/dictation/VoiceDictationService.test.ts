import {
  VoiceDictationProviderUnavailableError,
  VoiceDictationService,
} from '../../../../../src/domain/channels/voice/dictation/VoiceDictationService.js';
import type {
  VoiceDictationAudioChunk,
  VoiceDictationAudioPort,
  VoiceDictationConsentSnapshot,
  VoiceDictationProjectContext,
  VoiceDictationReceipt,
  VoiceDictationSurfacePort,
  VoiceDictationTargetPort,
  VoiceDictationTranscriberPort,
} from '../../../../../src/contracts/voice/VoiceDictationContract.js';

const CAPTURE_ACCEPTED: VoiceDictationConsentSnapshot = {
  records: [
    { scope: 'voice-capture-local', state: 'accepted', version: '1.0', updatedAt: null },
    { scope: 'voice-paste-external', state: 'accepted', version: '1.0', updatedAt: null },
  ],
};

const CAPTURE_ONLY: VoiceDictationConsentSnapshot = {
  records: [
    { scope: 'voice-capture-local', state: 'accepted', version: '1.0', updatedAt: null },
  ],
};

describe('VoiceDictationService', () => {
  it('refuses to capture when the capture consent was never granted', async () => {
    const harness = build({ consent: { records: [] } });

    const result = await harness.service.run();

    expect(result.status).toBe('consent-denied');
    expect(harness.events).toEqual([]);
    expect(harness.chunkRequests).toBe(0);
    expect(harness.receipts).toHaveLength(1);
    expect(harness.receipts[0].consent.pending).toEqual(['voice-capture-local']);
    expect(harness.receipts[0].writeOutcome).toBe('skipped');
  });

  it('writes the transcript into the foreign application and proves it in the receipt', async () => {
    const harness = build();

    const result = await harness.service.run();

    expect(result.status).toBe('completed');
    expect(result.transcript).toBe('ligar o projector');
    expect(harness.written).toEqual(['ligar o projector']);
    expect(harness.receipts[0]).toEqual(expect.objectContaining({
      destination: 'external-app',
      writeOutcome: 'written',
      provider: { providerId: 'whisper.cpp', modelId: 'base' },
      detectedLanguage: 'pt',
      stopReason: 'source-exhausted',
      rawAudioPersisted: false,
    }));
    expect(harness.receipts[0].consent.accepted).toEqual([
      'voice-capture-local',
      'voice-paste-external',
    ]);
  });

  it('keeps the text reachable when the foreign application refuses it', async () => {
    const harness = build({ writeFails: true });

    const result = await harness.service.run();

    expect(result.status).toBe('copied');
    expect(harness.kept).toEqual(['ligar o projector']);
    expect(harness.receipts[0].writeOutcome).toBe('copied');
    expect(harness.receipts[0].destination).toBe('clipboard');
  });

  it('does not write outside the app when the paste consent was revoked', async () => {
    const harness = build({
      consent: {
        records: [
          { scope: 'voice-capture-local', state: 'accepted', version: '1.0', updatedAt: null },
          { scope: 'voice-paste-external', state: 'revoked', version: '1.0', updatedAt: null },
        ],
      },
    });

    const result = await harness.service.run();

    expect(result.status).toBe('consent-denied');
    expect(harness.written).toEqual([]);
    expect(harness.kept).toEqual([]);
    expect(harness.receipts[0].writeOutcome).toBe('skipped');
    expect(harness.receipts[0].consent.revoked).toEqual(['voice-paste-external']);
  });

  it('never writes when the provider has no model to listen with', async () => {
    const harness = build({
      transcriber: {
        transcribe: async () => {
          throw new VoiceDictationProviderUnavailableError('whisper.cpp is not installed');
        },
      },
    });

    const result = await harness.service.run();

    expect(result.status).toBe('provider-unavailable');
    expect(harness.written).toEqual([]);
    expect(harness.receipts[0].error).toContain('whisper.cpp is not installed');
    expect(harness.receipts[0].provider.providerId).toBeNull();
  });

  it('reports an empty transcript without writing anything', async () => {
    const harness = build({
      transcriber: {
        transcribe: async () => ({
          text: '   ',
          language: 'pt',
          providerId: 'whisper.cpp',
          modelId: 'base',
        }),
      },
    });

    const result = await harness.service.run();

    expect(result.status).toBe('empty-transcript');
    expect(harness.written).toEqual([]);
    expect(harness.receipts[0].transcriptLength).toBe(0);
  });

  it('ends the capture when the operator goes silent', async () => {
    const harness = build({ chunks: [chunk(true), chunk(false), chunk(false)] });

    const result = await harness.service.run();

    expect(result.receipt.stopReason).toBe('silence');
    expect(harness.chunkRequests).toBe(3);
  });

  it('sends the project vocabulary to the recognizer', async () => {
    const harness = build({
      context: {
        scopeId: 'project:default/zavorth@anchor',
        vocabulary: [{ term: 'Zavorth', kind: 'proper-noun' }],
      },
    });

    await harness.service.run();

    expect(harness.requests[0].prompt).toContain('Zavorth');
    expect(harness.receipts[0].projectScopeId).toBe('project:default/zavorth@anchor');
  });

  it('records the failure when the capture cannot start', async () => {
    const harness = build({ audioFails: true });

    const result = await harness.service.run();

    expect(result.status).toBe('failed');
    expect(harness.written).toEqual([]);
    expect(harness.receipts[0].error).toContain('microphone is busy');
  });

  it('keeps the raw audio out of the receipt', async () => {
    const harness = build();

    await harness.service.run();

    expect(JSON.stringify(harness.receipts[0])).not.toContain('RIFF');
    expect(harness.receipts[0].rawAudioPersisted).toBe(false);
  });

  function build(options: {
    consent?: VoiceDictationConsentSnapshot;
    chunks?: VoiceDictationAudioChunk[];
    context?: VoiceDictationProjectContext | null;
    transcriber?: VoiceDictationTranscriberPort;
    writeFails?: boolean;
    audioFails?: boolean;
  } = {}) {
    const events: string[] = [];
    const written: string[] = [];
    const kept: string[] = [];
    const receipts: VoiceDictationReceipt[] = [];
    const requests: Array<{ prompt: string | null; languageHint: string | null }> = [];
    let chunkRequests = 0;
    let elapsedMs = 0;

    const audio: VoiceDictationAudioPort = {
      contentType: 'audio/wav',
      start: async () => {
        events.push('audio:start');
        if (options.audioFails) {
          throw new Error('microphone is busy');
        }
      },
      nextChunk: async () => {
        chunkRequests += 1;
        elapsedMs += 1_000;
        const chunks = options.chunks ?? [chunk(true)];
        return chunks[chunkRequests - 1] ?? null;
      },
      stop: async () => {
        events.push('audio:stop');
      },
    };

    const transcriber: VoiceDictationTranscriberPort = options.transcriber ?? {
      transcribe: async (request) => {
        requests.push({ prompt: request.prompt, languageHint: request.languageHint });
        return {
          text: 'ligar o projector',
          language: 'pt',
          providerId: 'whisper.cpp',
          modelId: 'base',
        };
      },
    };

    const surface: VoiceDictationSurfacePort = {
      showListening: async () => {
        events.push('surface:listening');
      },
      showWaveform: async (energy) => {
        events.push(`surface:waveform:${energy}`);
      },
      showTranscript: async (text) => {
        events.push(`surface:transcript:${text}`);
      },
      showResult: async (summary) => {
        events.push(`surface:result:${summary}`);
      },
    };

    const target: VoiceDictationTargetPort = {
      write: async (text) => {
        if (options.writeFails) {
          throw new Error('no focused field');
        }
        written.push(text);
      },
      keep: async (text) => {
        kept.push(text);
      },
    };

    const service = new VoiceDictationService({
      audio,
      transcriber,
      target,
      surface,
      consent: {
        load: async () => options.consent ?? CAPTURE_ACCEPTED,
      },
      receipts: {
        write: async (receipt) => {
          receipts.push(receipt);
        },
      },
      context: options.context
        ? { load: async () => options.context ?? null }
        : { load: async () => null },
      now: () => new Date(Date.parse('2026-11-06T12:00:00.000Z') + elapsedMs),
      newId: () => 'voice-dictation-1',
    });

    return {
      service,
      events,
      written,
      kept,
      receipts,
      requests,
      get chunkRequests() {
        return chunkRequests;
      },
    };
  }
});

function chunk(speechLikely: boolean): VoiceDictationAudioChunk {
  return {
    bytes: new Uint8Array([0x52, 0x49, 0x46, 0x46]),
    speechLikely,
    energy: speechLikely ? 0.6 : 0.01,
  };
}
