import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { VoiceDictationReadinessService } from '../../../../../../src/domain/channels/infrastructure/adapters/voice/VoiceDictationReadinessService.js';
import { VoiceDictationReceiptFileStorage } from '../../../../../../src/domain/channels/infrastructure/adapters/voice/VoiceDictationReceiptFileStorage.js';

const consent = (statuses: Record<string, 'accepted' | 'pending' | 'revoked'>) => ({
  getStatus: (userId: string, scope = 'voice-capture-local') => ({
    id: `${userId}:${scope}`,
    userId,
    status: statuses[scope] ?? 'pending',
    acceptedAt: statuses[scope] === 'accepted' ? '2026-11-07T12:00:00.000Z' : null,
    revokedAt: statuses[scope] === 'revoked' ? '2026-11-07T12:00:00.000Z' : null,
    scope,
    version: '1.0',
  }),
});

describe('VoiceDictationReadinessService (a única verdade sobre o ditado)', () => {
  let directory: string;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-voice-readiness-'));
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('reports the three capabilities, one by one', () => {
    const service = new VoiceDictationReadinessService({
      operator: 'operator',
      consent: consent({
        'voice-capture-local': 'accepted',
        'voice-paste-external': 'pending',
        'voice-mute-other-apps': 'revoked',
      }),
      preferences: { resolveStt: () => ({ ok: false, code: 'stt_not_configured', message: 'none', configureHint: 'hint' }) },
      local: { probeLocalReadiness: () => ({ ready: false, binaryPath: null, modelPath: '/models/ggml-tiny.bin', reason: 'model not found' }) },
      receipts: new VoiceDictationReceiptFileStorage(path.join(directory, 'receipts.jsonl')),
      paste: { isSupported: () => true, describe: () => 'xdotool ctrl+v' },
    });

    const readiness = service.read();

    expect(readiness.capabilities.map((capability) => capability.scope)).toEqual([
      'voice-capture-local',
      'voice-paste-external',
      'voice-mute-other-apps',
    ]);
    expect(readiness.capabilities.map((capability) => capability.status)).toEqual([
      'accepted',
      'pending',
      'revoked',
    ]);
  });

  it('says which recognizer was chosen, and where the choice came from', () => {
    const service = new VoiceDictationReadinessService({
      consent: consent({}),
      preferences: {
        resolveStt: () => ({
          ok: true,
          providers: ['whisper.cpp'],
          model: 'base',
          language: 'pt',
          source: 'preference',
        }),
      },
      local: { probeLocalReadiness: () => ({ ready: true, binaryPath: '/opt/whisper-cli', modelPath: '/models/ggml-tiny.bin', reason: null }) },
      receipts: new VoiceDictationReceiptFileStorage(path.join(directory, 'receipts.jsonl')),
      paste: { isSupported: () => false, describe: () => 'unsupported' },
    });

    const readiness = service.read();

    expect(readiness.recognition.configured).toBe(true);
    expect(readiness.recognition.source).toBe('preference');
    expect(readiness.recognition.providers).toEqual(['whisper.cpp']);
    expect(readiness.recognition.local.ready).toBe(true);
    expect(readiness.recognition.local.binaryPath).toBe('/opt/whisper-cli');
    expect(readiness.paste.supported).toBe(false);
  });

  it('says why no recognizer was chosen', () => {
    const service = new VoiceDictationReadinessService({
      consent: consent({}),
      preferences: {
        resolveStt: () => ({
          ok: false,
          code: 'stt_not_configured',
          message: 'Zavorth will not pick a default speech model for you.',
          configureHint: 'hint',
        }),
      },
      local: { probeLocalReadiness: () => ({ ready: false, binaryPath: null, modelPath: '/models/ggml-tiny.bin', reason: 'model not found' }) },
      receipts: new VoiceDictationReceiptFileStorage(path.join(directory, 'receipts.jsonl')),
      paste: { isSupported: () => true, describe: () => 'powershell keybd_event' },
    });

    const readiness = service.read();

    expect(readiness.recognition.configured).toBe(false);
    expect(readiness.recognition.reason).toContain('will not pick a default speech model');
    expect(readiness.recognition.local.reason).toBe('model not found');
  });

  it('counts the proofs that exist', () => {
    const receipts = new VoiceDictationReceiptFileStorage(path.join(directory, 'receipts.jsonl'));
    const service = new VoiceDictationReadinessService({
      consent: consent({}),
      preferences: { resolveStt: () => ({ ok: false, code: 'stt_not_configured', message: 'none', configureHint: 'hint' }) },
      local: { probeLocalReadiness: () => ({ ready: false, binaryPath: null, modelPath: '/models/ggml-tiny.bin', reason: null }) },
      receipts,
      paste: { isSupported: () => true, describe: () => 'powershell keybd_event' },
    });

    expect(service.read().receipts.count).toBe(0);
    expect(service.read().receipts.path).toBe(receipts.getFilePath());
  });
});
