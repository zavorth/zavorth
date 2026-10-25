import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { RemoteModelCatalogSyncService } from '../../../src/domain/providers/catalog/RemoteModelCatalogSyncService.js';
import { RemoteModelCatalogSource } from '../../../src/domain/providers/infrastructure/catalog/RemoteModelCatalogSource.js';
import type { ModelCatalogSource } from '../../../src/domain/providers/catalog/ModelCatalogSource.js';
import type { ProviderDefinition } from '../../../src/domain/providers/catalog/DynamicModelCatalogService.js';

function remoteSource(fetchImpl: jest.Mock): RemoteModelCatalogSource {
  return new RemoteModelCatalogSource({
    url: 'https://catalog.invalid/api.json',
    fetchImpl: fetchImpl as unknown as typeof fetch,
  });
}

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

      const fetchImpl = jest.fn(async () => ({ ok: true, json: async () => payload })) as unknown as jest.Mock;
      const sync = new RemoteModelCatalogSyncService({
        source: remoteSource(fetchImpl),
        cachePath,
      });

      const result = await sync.sync({ force: true });

      expect(result.status).toBe('synced');
      expect(result.modelCount).toBe(3);

      const cached = JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
      const models = cached.providers['proof-provider'].models;
      expect(models['whisper-large-v3'].modalities).toEqual({ input: ['audio'], output: ['text'] });
      expect(models['tts-hd'].modalities).toEqual({ input: ['text'], output: [] });
      expect(models['plain-chat'].modalities).toBeUndefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refreshes a cache written in the previous format without a manual sync', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sync-stale-'));
    try {
      const cachePath = path.join(dir, 'models.json');
      // Previous format: a bare provider map, written moments ago.
      fs.writeFileSync(
        cachePath,
        JSON.stringify({ 'old-provider': { id: 'old-provider', name: 'Old', models: {} } }),
        'utf-8',
      );

      const payload = {
        'proof-provider': {
          id: 'proof-provider',
          name: 'Proof',
          models: {
            'fresh-model': { id: 'fresh-model', name: 'Fresh' },
          },
        },
      };
      const fetchImpl = jest.fn(async () => ({ ok: true, json: async () => payload })) as unknown as jest.Mock;
      const sync = new RemoteModelCatalogSyncService({
        source: remoteSource(fetchImpl),
        cachePath,
      });

      const result = await sync.sync();

      expect(result.status).toBe('synced');
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      const cached = JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
      expect(cached.providers['proof-provider']).toBeDefined();
      expect(cached.providers['old-provider']).toBeUndefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps a fresh cache of the current format without hitting the network', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sync-fresh-'));
    try {
      const cachePath = path.join(dir, 'models.json');
      const payload = {
        'proof-provider': {
          id: 'proof-provider',
          name: 'Proof',
          models: { 'fresh-model': { id: 'fresh-model', name: 'Fresh' } },
        },
      };
      const fetchImpl = jest.fn(async () => ({ ok: true, json: async () => payload })) as unknown as jest.Mock;
      const sync = new RemoteModelCatalogSyncService({
        source: remoteSource(fetchImpl),
        cachePath,
      });

      await sync.sync({ force: true });
      fetchImpl.mockClear();

      const result = await sync.sync();

      expect(result.status).toBe('fresh');
      expect(fetchImpl).not.toHaveBeenCalled();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refreshes a fresh cache when the caller forces a sync', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sync-forced-'));
    try {
      const cachePath = path.join(dir, 'models.json');
      const payload = {
        'proof-provider': {
          id: 'proof-provider',
          name: 'Proof',
          models: { 'fresh-model': { id: 'fresh-model', name: 'Fresh' } },
        },
      };
      const fetchImpl = jest.fn(async () => ({ ok: true, json: async () => payload })) as unknown as jest.Mock;
      const sync = new RemoteModelCatalogSyncService({
        source: remoteSource(fetchImpl),
        cachePath,
      });

      await sync.sync({ force: true });
      fetchImpl.mockClear();

      const result = await sync.sync({ force: true });

      expect(result.status).toBe('synced');
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps the cache on disk when the source fails', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sync-failure-'));
    try {
      const cachePath = path.join(dir, 'models.json');
      const payload = {
        'proof-provider': {
          id: 'proof-provider',
          name: 'Proof',
          models: { 'fresh-model': { id: 'fresh-model', name: 'Fresh' } },
        },
      };
      const fetchImpl = jest.fn(async () => ({ ok: true, json: async () => payload })) as unknown as jest.Mock;
      const sync = new RemoteModelCatalogSyncService({
        source: remoteSource(fetchImpl),
        cachePath,
      });
      await sync.sync({ force: true });

      const failing: ModelCatalogSource = {
        id: 'failing-source',
        fetchCatalog: async () => {
          throw new Error('upstream unreachable');
        },
      };
      const failingSync = new RemoteModelCatalogSyncService({ source: failing, cachePath });

      const result = await failingSync.sync({ force: true });

      expect(result.status).toBe('failed');
      expect(result.error).toContain('upstream unreachable');
      const cached = JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
      expect(cached.providers['proof-provider']).toBeDefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('accepts any catalog source, so the catalog origin can be swapped', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sync-source-'));
    try {
      const cachePath = path.join(dir, 'models.json');
      const providers = new Map<string, ProviderDefinition>([
        ['mirror-provider', { id: 'mirror-provider', name: 'Mirror', models: {} }],
      ]);
      const mirror: ModelCatalogSource = {
        id: 'private-mirror',
        fetchCatalog: async () => ({ providers, modelCount: 0 }),
      };
      const sync = new RemoteModelCatalogSyncService({ source: mirror, cachePath });

      const result = await sync.sync({ force: true });

      expect(result.status).toBe('synced');
      expect(result.providerCount).toBe(1);
      const cached = JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
      expect(cached.providers['mirror-provider']).toBeDefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
