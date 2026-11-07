import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { composeVoiceDictation } from '../../../../../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoiceDictationComposition.js';
import { VoiceDictationPcmAudioAdapter } from '../../../../../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoiceDictationPcmAudioAdapter.js';
import { VoiceDictationSurfaceAdapter } from '../../../../../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoiceDictationSurfaceAdapter.js';
import { VoiceDictationReceiptFileStorage } from '../../../../../../../src/domain/channels/infrastructure/adapters/voice/VoiceDictationReceiptFileStorage.js';
import {
  VoiceConsentService,
  type ConsentRecord,
  type ConsentServiceStorage,
} from '../../../../../../../src/domain/channels/voice/VoiceConsentService.js';
import type {
  VoiceDictationAudioPort,
  VoiceDictationSurfaceEvent,
} from '../../../../../../../src/contracts/voice/VoiceDictationContract.js';
import type { AudioTranscriptionInput, AudioTranscriptionResult } from '../../../../../../../src/domain/channels/application/AudioTranscriptionService.js';

const OPERATOR = 'operator';

const createConsent = (accepted: readonly string[]): VoiceConsentService => {
  const records = new Map<string, ConsentRecord>();
  const storage: ConsentServiceStorage = {
    load: (userId, scope) => records.get(`${userId}:${scope}`) ?? null,
    save: (record) => {
      records.set(`${record.userId}:${record.scope}`, record);
    },
  };
  const service = new VoiceConsentService(storage);
  for (const scope of accepted) {
    service.accept({ userId: OPERATOR, scope });
  }
  return service;
};

/**
 * An audio source that delivered one frame of speech and then ran out.
 *
 * The core treats an empty capture as an empty transcript and never reaches
 * the recognizer, so a test that wants to prove what happens *after* the
 * capture has to deliver real bytes.
 */
const spokenAudio = (): VoiceDictationAudioPort => {
  let delivered = false;
  return {
    contentType: 'audio/wav',
    start: async () => undefined,
    nextChunk: async () => {
      if (delivered) {
        return null;
      }
      delivered = true;
      return { bytes: new Uint8Array(2_000), speechLikely: true, energy: 0.5 };
    },
    stop: async () => undefined,
  };
};

const transcribed = (text: string): AudioTranscriptionResult => ({
  ok: true,
  text,
  provider: 'whisper.cpp',
  model: 'base',
  language: 'pt-BR',
  attempts: [],
  error: null,
});

describe('VoiceDictationComposition (the ditado encontra a máquina)', () => {
  let directory: string;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-voice-composition-'));
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('writes the transcript into the focused field and proves it', async () => {
    const calls: string[] = [];
    const events: VoiceDictationSurfaceEvent[] = [];
    const receipts = new VoiceDictationReceiptFileStorage(
      path.join(directory, 'receipts.jsonl'),
    );

    const { service } = composeVoiceDictation({
      host: {
        audio: spokenAudio(),
        clipboard: {
          writeText: async (text: string) => {
            calls.push(`clipboard:${text}`);
          },
        },
        paste: {
          pasteIntoFocusedField: async () => {
            calls.push('paste');
          },
        },
        surface: new VoiceDictationSurfaceAdapter({
          sink: { emit: (event) => { events.push(event); } },
        }),
      },
      userId: OPERATOR,
      consent: createConsent(['voice-capture-local', 'voice-paste-external']),
      transcription: { transcribe: async () => transcribed('olá mundo') },
      receipts,
      now: () => new Date('2026-11-07T12:00:00.000Z'),
    });

    const result = await service.run();

    expect(result.status).toBe('completed');
    expect(result.transcript).toBe('olá mundo');
    expect(calls).toEqual(['clipboard:olá mundo', 'paste']);

    expect(result.receipt.consent.accepted).toEqual([
      'voice-capture-local',
      'voice-paste-external',
    ]);
    expect(result.receipt.provider.providerId).toBe('whisper.cpp');
    expect(result.receipt.detectedLanguage).toBe('pt-BR');
    expect(result.receipt.destination).toBe('external-app');
    expect(result.receipt.writeOutcome).toBe('written');
    expect(result.receipt.transcriptLength).toBe('olá mundo'.length);
    expect(result.receipt.rawAudioPersisted).toBe(false);
    expect(result.receipt.createdAt).toBe('2026-11-07T12:00:00.000Z');
  });

  it('leaves the proof on disk, even when the paste is refused', async () => {
    const receipts = new VoiceDictationReceiptFileStorage(
      path.join(directory, 'receipts.jsonl'),
    );

    const { service } = composeVoiceDictation({
      host: {
        audio: spokenAudio(),
        clipboard: { writeText: async () => undefined },
        paste: {
          pasteIntoFocusedField: async () => {
            throw new Error('the foreground application refused the keystroke');
          },
        },
        surface: new VoiceDictationSurfaceAdapter({ sink: { emit: () => undefined } }),
      },
      userId: OPERATOR,
      consent: createConsent(['voice-capture-local', 'voice-paste-external']),
      transcription: { transcribe: async () => transcribed('olá mundo') },
      receipts,
      now: () => new Date('2026-11-07T12:00:00.000Z'),
    });

    const result = await service.run();

    expect(result.status).toBe('copied');
    expect(result.receipt.destination).toBe('clipboard');
    expect(result.receipt.writeOutcome).toBe('copied');
    expect(receipts.count()).toBe(1);
    expect(receipts.read()[0]?.writeOutcome).toBe('copied');
  });

  it('refuses to write outside Zavorth when the capability was not granted', async () => {
    const pasted: string[] = [];
    const receipts = new VoiceDictationReceiptFileStorage(
      path.join(directory, 'receipts.jsonl'),
    );

    const { service } = composeVoiceDictation({
      host: {
        audio: spokenAudio(),
        clipboard: { writeText: async () => undefined },
        paste: {
          pasteIntoFocusedField: async () => {
            pasted.push('paste');
          },
        },
        surface: new VoiceDictationSurfaceAdapter({ sink: { emit: () => undefined } }),
      },
      userId: OPERATOR,
      consent: createConsent(['voice-capture-local']),
      transcription: { transcribe: async () => transcribed('olá mundo') },
      receipts,
      now: () => new Date('2026-11-07T12:00:00.000Z'),
    });

    const result = await service.run();

    expect(result.status).toBe('consent-denied');
    expect(pasted).toEqual([]);
    expect(result.receipt.destination).toBeNull();
    expect(result.receipt.consent.pending).toEqual(['voice-paste-external']);
    expect(receipts.count()).toBe(1);
  });

  it('does not touch the microphone when the capture capability was not granted', async () => {
    let started = false;
    const receipts = new VoiceDictationReceiptFileStorage(
      path.join(directory, 'receipts.jsonl'),
    );

    const { service } = composeVoiceDictation({
      host: {
        audio: {
          contentType: 'audio/wav',
          start: async () => {
            started = true;
          },
          nextChunk: async () => null,
          stop: async () => undefined,
        },
        clipboard: { writeText: async () => undefined },
        paste: { pasteIntoFocusedField: async () => undefined },
        surface: new VoiceDictationSurfaceAdapter({ sink: { emit: () => undefined } }),
      },
      userId: OPERATOR,
      consent: createConsent([]),
      transcription: { transcribe: async () => transcribed('olá mundo') },
      receipts,
      now: () => new Date('2026-11-07T12:00:00.000Z'),
    });

    const result = await service.run();

    expect(result.status).toBe('consent-denied');
    expect(started).toBe(false);
    expect(receipts.count()).toBe(1);
  });

  it('hands the recognizer a real WAV container when the host captured raw PCM', async () => {
    const seen: AudioTranscriptionInput[] = [];
    const audio = new VoiceDictationPcmAudioAdapter();
    const receipts = new VoiceDictationReceiptFileStorage(
      path.join(directory, 'receipts.jsonl'),
    );

    const { service } = composeVoiceDictation({
      host: {
        audio,
        clipboard: { writeText: async () => undefined },
        paste: { pasteIntoFocusedField: async () => undefined },
        surface: new VoiceDictationSurfaceAdapter({ sink: { emit: () => undefined } }),
      },
      userId: OPERATOR,
      consent: createConsent(['voice-capture-local', 'voice-paste-external']),
      transcription: {
        transcribe: async (input: AudioTranscriptionInput) => {
          seen.push(input);
          return transcribed('texto colado');
        },
      },
      receipts,
      now: () => new Date('2026-11-07T12:00:00.000Z'),
    });

    const frames = new Uint8Array(3_000);
    const originalStart = audio.start.bind(audio);
    audio.start = async () => {
      await originalStart();
      audio.push(frames);
      audio.close();
    };

    const result = await service.run();

    expect(result.status).toBe('completed');
    expect(seen).toHaveLength(1);
    expect(seen[0]?.mimeType).toBe('audio/wav');
    expect(seen[0]?.audio.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(seen[0]?.audio.length).toBe(44 + frames.length);
  });

  it('fails loudly when no recognizer can listen, and still leaves the proof', async () => {
    const receipts = new VoiceDictationReceiptFileStorage(
      path.join(directory, 'receipts.jsonl'),
    );

    const { service } = composeVoiceDictation({
      host: {
        audio: spokenAudio(),
        clipboard: { writeText: async () => undefined },
        paste: { pasteIntoFocusedField: async () => undefined },
        surface: new VoiceDictationSurfaceAdapter({ sink: { emit: () => undefined } }),
      },
      userId: OPERATOR,
      consent: createConsent(['voice-capture-local', 'voice-paste-external']),
      transcription: {
        transcribe: async () => ({
          ok: false,
          text: null,
          provider: null,
          model: null,
          language: null,
          attempts: [],
          error: 'Zavorth will not pick a default speech model for you.',
        }),
      },
      receipts,
      now: () => new Date('2026-11-07T12:00:00.000Z'),
    });

    const result = await service.run();

    expect(result.status).toBe('provider-unavailable');
    expect(result.receipt.error).toContain('default speech model');
    expect(result.receipt.destination).toBeNull();
    expect(receipts.count()).toBe(1);
  });
});
