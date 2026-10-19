import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { RemoteModelCatalogSyncService } from '../../../src/domain/providers/catalog/RemoteModelCatalogSyncService.js';

describe('RemoteModelCatalogSyncService modalities propagation', () => {
  it('persists declared modalities into the cache file and normalizes partial declarations', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sync-'));
    try {
      const cachePath = path.join(dir, 'models.json');
      const payload = {
        'proof-provider': {
          id: 'proof-provider',
          name: 'Proof',
          models: {
            'whisper-large-v3': {
              id: 'whisper-large-v3',
              name: 'Whisper Large v3',
              modalities: { input: ['audio'], output: ['text'] },
            },
            'tts-hd': {
              id: 'tts-hd',
              name: 'TTS HD',
              modalities: { input: ['text'] },
            },
            'plain-chat': {
              id: 'plain-chat',
              name: 'Plain Chat',
            },
          },
        },
      };

      const fetchImpl = jest.fn(async () => ({ ok: true, json: async () => payload })) as unknown as typeof fetch;
      const sync = new RemoteModelCatalogSyncService({
        url: 'https://catalog.invalid/api.json',
        fetchImpl,
        cachePath,
      });

      const result = await sync.sync({ force: true });

      expect(result.status).toBe('synced');
      expect(result.modelCount).toBe(3);

      const cached = JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
      const models = cached['proof-provider'].models;
      expect(models['whisper-large-v3'].modalities).toEqual({ input: ['audio'], output: ['text'] });
      expect(models['tts-hd'].modalities).toEqual({ input: ['text'], output: [] });
      expect(models['plain-chat'].modalities).toBeUndefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
