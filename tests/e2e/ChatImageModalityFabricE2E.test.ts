import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { ProviderProbeLadderService } from '../../src/domain/providers/infrastructure/interview/ProviderProbeLadderService.js';
import { ImageModalityContractHarness } from '../../src/domain/providers/infrastructure/harness/ImageModalityContractHarness.js';
import { AdapterFabricRegistry } from '../../src/domain/providers/infrastructure/fabric/AdapterFabricRegistry.js';
import { absorbMediaGenerationAdapters } from '../../src/domain/providers/infrastructure/fabric/AdapterFabricAbsorption.js';
import { DirectImageGenerationLiveAdapter } from '../../src/domain/channels/infrastructure/adapters/media/MediaGenerationLiveAdapters.js';
import { createDeclarativeProviderPlugin } from '../../src/domain/providers/infrastructure/plugin/DeclarativeProviderPlugin.js';
import { ProviderPluginSeam } from '../../src/domain/providers/infrastructure/plugin/ProviderPluginSeam.js';
import { resolveProviderModalities } from '../../src/domain/providers/infrastructure/plugin/ProviderModalityResolver.js';

const PLUGIN_ID = 'fixture-multimodal';
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

interface FixtureServer {
  baseUrl: string;
  close(): Promise<void>;
}

async function startFixtureServer(): Promise<FixtureServer> {
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const url = String(req.url || '');
      const method = String(req.method || 'GET').toUpperCase();
      const sendJson = (status: number, payload: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(payload));
      };

      const auth = String(req.headers.authorization || '');
      if (!auth.startsWith('Bearer ') || auth.length <= 'Bearer '.length) {
        sendJson(401, { error: { message: 'missing bearer token' } });
        return;
      }

      if (method === 'GET' && url.endsWith('/models')) {
        sendJson(200, { data: [{ id: 'fixture-model', object: 'model' }] });
        return;
      }

      if (method === 'POST' && url.endsWith('/v1/chat/completions')) {
        sendJson(200, {
          id: 'chatcmpl-fixture',
          object: 'chat.completion',
          choices: [
            { index: 0, message: { role: 'assistant', content: 'pong' }, finish_reason: 'stop' },
          ],
        });
        return;
      }

      if (method === 'POST' && url.endsWith('/v1/images/generations')) {
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
        } catch {
          body = {};
        }
        const model = typeof body.model === 'string' ? body.model : '';
        if (model === 'fixture-broken') {
          sendJson(500, { error: { message: 'image generator exploded' } });
          return;
        }
        if (model.startsWith('invalid')) {
          sendJson(400, { error: { message: `unknown model: ${model}` } });
          return;
        }
        sendJson(200, { created: 1, data: [{ b64_json: TINY_PNG_BASE64 }] });
        return;
      }

      sendJson(404, { error: { message: `no fixture route for ${method} ${url}` } });
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close(): Promise<void> {
      return new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      });
    },
  };
}

function buildPlugin(baseUrl: string) {
  return createDeclarativeProviderPlugin({
    id: PLUGIN_ID,
    label: 'Fixture Multimodal',
    protocol: 'openai_compatible',
    baseUrl,
    credentialEnv: 'FIXTURE_MULTIMODAL_KEY',
    defaultModel: 'fixture-model',
    capabilities: { chat: true, streaming: true },
    modalities: [{ modality: 'image', protocol: 'openai_compatible', defaultModel: 'fixture-image-model' }],
  });
}

function buildImageAdapter(baseUrl: string, modelId: string): DirectImageGenerationLiveAdapter {
  return new DirectImageGenerationLiveAdapter({
    adapterId: PLUGIN_ID,
    providerId: PLUGIN_ID,
    baseUrl: `${baseUrl}/v1`,
    apiKey: 'fixture-secret',
    modelId,
  });
}

describe('Chat + image declarative provider through the Fabric (end-to-end)', () => {
  let fixture: FixtureServer;
  let previousAllowPrivate: string | undefined;

  beforeEach(async () => {
    previousAllowPrivate = process.env.ALLOW_PRIVATE_PROVIDER_TARGETS;
    process.env.ALLOW_PRIVATE_PROVIDER_TARGETS = 'true';
    fixture = await startFixtureServer();
  });

  afterEach(async () => {
    ProviderPluginSeam.resetForTests();
    if (previousAllowPrivate === undefined) {
      delete process.env.ALLOW_PRIVATE_PROVIDER_TARGETS;
    } else {
      process.env.ALLOW_PRIVATE_PROVIDER_TARGETS = previousAllowPrivate;
    }
    await fixture.close();
  });

  it('proves a single declarative file serving chat and image with live evidence', async () => {
    const plugin = buildPlugin(fixture.baseUrl);

    const bindings = resolveProviderModalities(plugin.metadata);
    expect(bindings.map((binding) => binding.modality)).toEqual(['chat', 'image']);
    expect(bindings[1]?.delivery).toBe('sync');
    expect(bindings[1]?.inputs).toEqual(['text']);

    ProviderPluginSeam.register(plugin);
    expect(ProviderPluginSeam.has(PLUGIN_ID)).toBe(true);

    const ladder = new ProviderProbeLadderService();
    const observation = await ladder.probe({
      providerId: PLUGIN_ID,
      baseUrl: fixture.baseUrl,
      apiKey: 'fixture-secret',
      defaultModel: 'fixture-model',
    });
    expect(observation.observation).toBe('okCompatible');
    expect(observation.discoveredModels).toContain('fixture-model');

    const adapter = buildImageAdapter(fixture.baseUrl, 'fixture-image-model');
    const report = await new ImageModalityContractHarness().execute({
      providerId: PLUGIN_ID,
      adapter,
      baseUrl: `${fixture.baseUrl}/v1`,
      modelId: 'fixture-image-model',
      prompt: 'a tiny red square',
      timeoutMs: 5_000,
    });
    expect(report.allPassed).toBe(true);
    expect(report.failedCount).toBe(0);
    const errorMapping = report.checks.find((check) => check.id === 'error_mapping');
    expect(String(errorMapping?.details?.capturedErrorMessage)).toContain('unknown model');

    const fabric = new AdapterFabricRegistry();
    expect(absorbMediaGenerationAdapters(fabric, [adapter])).toBe(1);
    const resolved = fabric.resolveFirst({ modality: 'image', providerId: PLUGIN_ID, delivery: 'sync' });
    expect(resolved?.adapter).toBe(adapter);
    expect(fabric.summarize().image).toBe(1);
  });

  it('fails the image ruler closed when the live generator breaks', async () => {
    const plugin = buildPlugin(fixture.baseUrl);
    ProviderPluginSeam.register(plugin);

    const adapter = buildImageAdapter(fixture.baseUrl, 'fixture-broken');
    const report = await new ImageModalityContractHarness().execute({
      providerId: PLUGIN_ID,
      adapter,
      baseUrl: `${fixture.baseUrl}/v1`,
      modelId: 'fixture-broken',
      prompt: 'a broken square',
      timeoutMs: 5_000,
    });

    expect(report.allPassed).toBe(false);
    const generation = report.checks.find((check) => check.id === 'generation_request');
    expect(generation?.passed).toBe(false);
    expect(generation?.error).toContain('image generator exploded');
    const egress = report.checks.find((check) => check.id === 'egress_guard');
    expect(egress?.passed).toBe(true);
    const timeout = report.checks.find((check) => check.id === 'timeout_budget');
    expect(timeout?.passed).toBe(true);
  });
});
