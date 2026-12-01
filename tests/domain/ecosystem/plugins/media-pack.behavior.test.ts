import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';


const requireFromTest = createRequire(__filename);
const PLUGINS = path.resolve(__dirname, '../../../../plugins/');

function createMockCtx(workspace: string, permission = true) {
  const capabilities = new Map<string, (args: unknown) => Promise<{ output: Record<string, unknown> }>>();
  const specialized: Array<string | Record<string, unknown>> = [];
  return {
    capabilities,
    specialized,
    ctx: {
      bindCapability(id: string, handler: (args: unknown) => Promise<{ output: Record<string, unknown> }>) {
        capabilities.set(id, handler);
      },
      registerImageGenProvider() {
        specialized.push('image_gen');
      },
      registerTtsProvider(binding?: Record<string, unknown>) {
        specialized.push(binding || 'tts');
      },
      registerTranscriptionProvider(binding?: Record<string, unknown>) {
        specialized.push(binding || 'transcription');
      },
      registerVideoGenProvider() {
        specialized.push('video_gen');
      },
      getLogger() {
        return { debug() {}, info() {}, warn() {}, error() {} };
      },
      getWorkspacePath() {
        return workspace;
      },
      async requestPermission() {
        return permission;
      },
      emit() {},
    },
  };
}

describe('Wave 4 media pack', () => {
  const tempRoots: string[] = [];
  const prevEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...prevEnv };
    for (const root of tempRoots.splice(0)) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  function tempWorkspace() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-media-w4-'));
    tempRoots.push(root);
    return root;
  }

  it('media-image-gen status and soft-fail generate without key', async () => {
    delete process.env.OPENAI_API_KEY;
    delete process.env.XAI_API_KEY;
    delete process.env.GROK_API_KEY;
    const root = tempWorkspace();
    const mod = requireFromTest(path.join(PLUGINS, 'media-image-gen/index.js'));
    const mock = createMockCtx(root, false);
    mod.register(mock.ctx);
    const status = await mock.capabilities.get('media.image.status')!({ input: {} });
    expect(status.output.ok).toBe(true);
    const gen = await mock.capabilities.get('media.image.generate')!({
      input: { prompt: 'a red cube' },
    });
    expect(gen.output.ok).toBe(false);
  });

  it('media-vision status does not leak keys', async () => {
    process.env.OPENAI_API_KEY = 'sk-vision-secret-leak-test';
    const root = tempWorkspace();
    const mod = requireFromTest(path.join(PLUGINS, 'media-vision/index.js'));
    const mock = createMockCtx(root);
    mod.register(mock.ctx);
    const status = await mock.capabilities.get('media.vision.status')!({ input: {} });
    expect(status.output.ok).toBe(true);
    expect(JSON.stringify(status.output)).not.toContain('sk-vision-secret-leak-test');
  });

  it('media-tts soft-fails without key', async () => {
    delete process.env.OPENAI_API_KEY;
    const root = tempWorkspace();
    const mod = requireFromTest(path.join(PLUGINS, 'media-tts/index.js'));
    const mock = createMockCtx(root, false);
    mod.register(mock.ctx);
    const status = await mock.capabilities.get('media.tts.status')!({ input: {} });
    expect(status.output.ok).toBe(true);
    const synth = await mock.capabilities.get('media.tts.synthesize')!({
      input: { text: 'hello wave four' },
    });
    expect(synth.output.ok).toBe(false);
    const binding = mock.specialized.find((entry) => typeof entry === 'object' && entry.kind === 'tts') as {
      metadata: { realtime: { pcm16: boolean } };
      handler: (input: Record<string, unknown>) => { ready: boolean; code?: string };
    };
    expect(binding.metadata.realtime.pcm16).toBe(true);
    expect(binding.handler({ action: 'readiness', config: {} })).toMatchObject({
      ready: false,
      code: 'realtime_credentials_required',
    });
  });

  it('media-tts returns in-memory realtime PCM16 without writing an artifact', async () => {
    const root = tempWorkspace();
    const pcm = Buffer.from([1, 0, 2, 0, 255, 127]);
    let requestBody: Record<string, unknown> | undefined;
    const server = http.createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        requestBody = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
        response.writeHead(200, { 'Content-Type': 'audio/pcm' });
        response.end(pcm);
      });
    });
    server.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const address = server.address() as AddressInfo;

    try {
      const mod = requireFromTest(path.join(PLUGINS, 'media-tts/index.js'));
      const mock = createMockCtx(root, true);
      mod.register(mock.ctx);
      const binding = mock.specialized.find((entry) => typeof entry === 'object' && entry.kind === 'tts') as {
        handler: (input: Record<string, unknown>) => Promise<Record<string, unknown>>;
      };
      const output = await binding.handler({
        action: 'synthesize',
        realtime: true,
        text: 'Speak this realtime answer',
        config: {
          apiKey: 'sk-local-realtime-test',
          baseUrl: `http://127.0.0.1:${address.port}/v1`,
          model: 'local-tts',
          voice: 'nova',
        },
      });

      expect(output).toMatchObject({
        ok: true,
        format: 'pcm',
        sampleRate: 24_000,
        bytes: pcm.byteLength,
        audioBase64: pcm.toString('base64'),
      });
      expect(requestBody).toMatchObject({
        model: 'local-tts',
        input: 'Speak this realtime answer',
        voice: 'nova',
        response_format: 'pcm',
      });
      expect(JSON.stringify(output)).not.toContain('sk-local-realtime-test');
      expect(fs.existsSync(path.join(root, '.zavorth', 'media-tts'))).toBe(false);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('media-tts defaults to the HTTPS OpenAI base URL', async () => {
    delete process.env.OPENAI_BASE_URL;
    delete process.env.OPENAI_API_BASE;
    const root = tempWorkspace();
    const mod = requireFromTest(path.join(PLUGINS, 'media-tts/index.js'));
    const mock = createMockCtx(root, true);
    mod.register(mock.ctx);
    const status = await mock.capabilities.get('media.tts.status')!({ input: {} });
    expect(status.output.ok).toBe(true);
    expect(status.output.baseUrlHost).toBe('api.openai.com');
  });

  it('media-tts rejects base URLs that break the transport policy', async () => {
    delete process.env.OPENAI_BASE_URL;
    delete process.env.OPENAI_API_BASE;
    const root = tempWorkspace();
    const mod = requireFromTest(path.join(PLUGINS, 'media-tts/index.js'));
    const mock = createMockCtx(root, true);
    mod.register(mock.ctx);

    const rejected = [
      { baseUrl: 'http://api.example.com/v1', reason: /https/iu },
      { baseUrl: 'http://localhost:8080/v1', reason: /loopback/iu },
      { baseUrl: 'https://user:secret@api.openai.com/v1', reason: /credentials/iu },
      { baseUrl: 'https://192.168.1.10/v1', reason: /not allowed/iu },
      { baseUrl: 'not a url', reason: /invalid/iu },
    ];

    for (const candidate of rejected) {
      const output = await mock.capabilities.get('media.tts.synthesize')!({
        input: {
          text: 'Speak this answer',
          config: { apiKey: 'sk-local-policy-test', baseUrl: candidate.baseUrl },
        },
      });
      expect(output.output.ok).toBe(false);
      expect(String(output.output.message)).toMatch(candidate.reason);
    }
  });

  it('media-transcription rejects path outside workspace', async () => {
    process.env.OPENAI_API_KEY = 'sk-test';
    const root = tempWorkspace();
    const mod = requireFromTest(path.join(PLUGINS, 'media-transcription/index.js'));
    const mock = createMockCtx(root, true);
    mod.register(mock.ctx);
    const result = await mock.capabilities.get('media.transcription.transcribe')!({
      input: { path: '..\\..\\Windows\\system.ini' },
    });
    expect(result.output.ok).toBe(false);
    const binding = mock.specialized.find((entry) => typeof entry === 'object' && entry.kind === 'transcription') as {
      metadata: { realtime: { streaming: boolean } };
      handler: (input: Record<string, unknown>) => { ready: boolean };
    };
    expect(binding.metadata.realtime.streaming).toBe(true);
    expect(binding.handler({ action: 'readiness', config: {} }).ready).toBe(true);
  });

  it('media-video-gen does not fake success without API config', async () => {
    delete process.env.VIDEO_GEN_API_KEY;
    delete process.env.VIDEO_GEN_BASE_URL;
    const root = tempWorkspace();
    const mod = requireFromTest(path.join(PLUGINS, 'media-video-gen/index.js'));
    const mock = createMockCtx(root, true);
    mod.register(mock.ctx);
    const status = await mock.capabilities.get('media.video.status')!({ input: {} });
    expect(status.output.ok).toBeDefined();
    const gen = await mock.capabilities.get('media.video.generate')!({
      input: { prompt: 'a flying car' },
    });
    expect(gen.output.ok).toBe(false);
    expect(String(gen.output.message || gen.output.setup || '')).toBeTruthy();
  });
});
