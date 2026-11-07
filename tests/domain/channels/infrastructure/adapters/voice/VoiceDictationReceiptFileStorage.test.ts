import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { VoiceDictationReceiptFileStorage } from '../../../../../../src/domain/channels/infrastructure/adapters/voice/VoiceDictationReceiptFileStorage.js';
import type { VoiceDictationReceipt } from '../../../../../../src/contracts/voice/VoiceDictationContract.js';

const receiptOf = (id: string): VoiceDictationReceipt => ({
  id,
  contractVersion: 'voice-dictation/v1',
  createdAt: '2026-11-07T12:00:00.000Z',
  consent: {
    required: ['voice-capture-local'],
    accepted: ['voice-capture-local'],
    revoked: [],
    pending: [],
  },
  provider: { providerId: 'whisper.cpp', modelId: 'base' },
  detectedLanguage: 'pt-BR',
  projectScopeId: 'project:zavorth',
  stopReason: 'silence',
  destination: 'external-app',
  writeOutcome: 'written',
  transcriptLength: 9,
  rawAudioPersisted: false,
  error: null,
});

describe('VoiceDictationReceiptFileStorage (the proof that outlives the dictation)', () => {
  let directory: string;
  let filePath: string;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-voice-receipts-'));
    filePath = path.join(directory, 'data', 'runtime', 'voice', 'receipts.jsonl');
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('keeps the receipts in the runtime data of the machine', () => {
    const storage = new VoiceDictationReceiptFileStorage(filePath);

    expect(storage.getFilePath()).toBe(filePath);
  });

  it('writes one receipt per line, so a proof is never half-written', async () => {
    const storage = new VoiceDictationReceiptFileStorage(filePath);

    await storage.write(receiptOf('one'));
    await storage.write(receiptOf('two'));

    const lines = fs.readFileSync(filePath, 'utf8').trim().split('\n');
    expect(lines).toHaveLength(2);
    expect(lines.every((line) => line.trim().startsWith('{'))).toBe(true);
  });

  it('reads back what it wrote, oldest first', async () => {
    const storage = new VoiceDictationReceiptFileStorage(filePath);

    await storage.write(receiptOf('one'));
    await storage.write(receiptOf('two'));

    const receipts = storage.read();
    expect(receipts.map((receipt) => receipt.id)).toEqual(['one', 'two']);
    expect(receipts[1]?.detectedLanguage).toBe('pt-BR');
    expect(receipts[1]?.rawAudioPersisted).toBe(false);
  });

  it('reads only the last receipts when asked', async () => {
    const storage = new VoiceDictationReceiptFileStorage(filePath);

    await storage.write(receiptOf('one'));
    await storage.write(receiptOf('two'));
    await storage.write(receiptOf('three'));

    expect(storage.read(2).map((receipt) => receipt.id)).toEqual(['two', 'three']);
    expect(storage.count()).toBe(3);
  });

  it('skips a damaged line instead of losing the other proofs', async () => {
    const storage = new VoiceDictationReceiptFileStorage(filePath);
    await storage.write(receiptOf('one'));

    fs.appendFileSync(filePath, '{not json}\n', 'utf8');
    await storage.write(receiptOf('two'));

    expect(storage.read().map((receipt) => receipt.id)).toEqual(['one', 'two']);
  });

  it('has nothing to say when there was no dictation', () => {
    const storage = new VoiceDictationReceiptFileStorage(filePath);

    expect(storage.read()).toEqual([]);
    expect(storage.count()).toBe(0);
  });
});
