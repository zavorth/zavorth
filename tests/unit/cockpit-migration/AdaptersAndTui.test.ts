import { describe, expect, it } from '@jest/globals';
import { PassThrough } from 'node:stream';
import {
  createConfiguredMultimodalMediaService,
  type MediaFetchLike,
} from '../../../src/domain/studio/infrastructure/PluggableMediaAdapters.js';
import { runInteractiveTui } from '../../../src/domain/surface/presentation/tui/InteractiveTuiRunner.js';

describe('Wave 4 — Pluggable Media Adapters & Interactive TUI Runner', () => {
  it('routes image generation local-first when both local and cloud adapters are configured', async () => {
    const calledUrls: string[] = [];
    const fakeFetch: MediaFetchLike = async (url) => {
      calledUrls.push(url);
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: [{ url: 'https://local.test/out.png' }] }),
      };
    };

    const service = createConfiguredMultimodalMediaService(
      {
        ZAVORTH_LOCAL_IMAGE_URL: 'http://127.0.0.1:8080',
        ZAVORTH_IMAGE_API_URL: 'https://cloud.example.com',
        ZAVORTH_IMAGE_API_KEY: 'sk-test',
        ZAVORTH_MUSIC_ENDPOINT: 'http://127.0.0.1:9090/music',
      },
      fakeFetch,
    );

    expect(service.listAdapters().length).toBe(3);

    const img = await service.generate({ modality: 'image', prompt: 'minimalist workspace' });
    expect(img.status).toBe('completed');
    expect(img.providerId).toBe('local-image-engine');
    expect(calledUrls[0]).toBe('http://127.0.0.1:8080/v1/images/generations');

    const music = await service.generate({ modality: 'music', prompt: 'calm lo-fi focus' });
    expect(music.providerId).toBe('configured-music-engine');
  });

  it('runs interactive TUI session commands and dispatches prompts through the canonical bridge', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    let captured = '';
    output.on('data', (chunk: Buffer) => {
      captured += chunk.toString('utf8');
    });

    const runPromise = runInteractiveTui({
      initialModel: 'auto',
      input,
      output,
      dispatch: async (prompt, _sid, model) => `Reply[${model}]: ${prompt}`,
    });

    input.write('/model local-coder\n');
    input.write('Explain DDD\n');
    input.write('/exit\n');
    input.end();

    await runPromise;

    expect(captured).toContain('Active TUI model switched to "local-coder".');
    expect(captured).toContain('Reply[local-coder]: Explain DDD');
    expect(captured).toContain('Closing TUI session.');
  });
});
