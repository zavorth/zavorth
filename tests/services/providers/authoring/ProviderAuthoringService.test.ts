/**
 * Behavior contracts for the provider authoring loop (Fase 3, Porta 3).
 *
 * The LLM seam is faked with scripted sources (the provider is mocked, never
 * the effect): the authored plugin performs REAL HTTP round-trips against a
 * fixture server that speaks a deliberately non-OpenAI envelope, and the
 * Universal Provider Contract Harness is the only door to registration.
 */

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

import { ProviderAuthoringService } from '../../../../src/domain/providers/infrastructure/authoring/ProviderAuthoringService.js';
import { loadDiskProviderPlugins } from '../../../../src/providers/plugins/PluginLoader.js';
import type { ChatMessage } from '../../../../src/providers/ILlmProvider.js';

interface FixtureServer {
  baseUrl: string;
  close(): Promise<void>;
}

async function startFixtureServer(): Promise<FixtureServer> {
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const auth = String(req.headers.authorization || '');
      if (!auth.startsWith('Bearer ') || auth.length <= 'Bearer '.length) {
        res.writeHead(401, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'unauthorized' }));
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ result: { text: 'pong' } }));
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close(): Promise<void> {
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

const DOCS = [
  '# Quirky API',
  '',
  'POST /  with JSON body {"input": "..."}',
  'Authorization: Bearer <key> header is required.',
  'Response body: {"result": {"text": "<the answer>"}}',
  'Model id: quirky-mini',
].join('\n');

function goodSource(baseUrl: string, apiKeyEnv: string): string {
  return [
    'interface AuthoredChatMessage { role: "user" | "assistant" | "system" | "tool"; content: string | null }',
    'interface AuthoredChatOptions { modelName?: string; maxTokens?: number; timeoutMs?: number; signal?: AbortSignal }',
    'interface AuthoredLlmResponse { content: string | null; toolCalls: never[]; finishReason: string; tokens?: { input: number; output: number } }',
    'interface AuthoredProvider {',
    '  name: string;',
    '  chat(messages: AuthoredChatMessage[], tools?: unknown, options?: AuthoredChatOptions): Promise<AuthoredLlmResponse>;',
    '}',
    'interface AuthoredProviderPlugin {',
    '  manifest: { name: string; envVars?: string[]; baseUrl?: string; authType?: "api_key" | "none"; defaultModel?: string };',
    '  create: (target?: unknown) => AuthoredProvider;',
    '}',
    '',
    'export const providerPlugin: AuthoredProviderPlugin = {',
    '  manifest: { name: "quirky-api", envVars: ["' + apiKeyEnv + '"], baseUrl: "' + baseUrl + '", authType: "api_key", defaultModel: "quirky-mini" },',
    '  create: (target?: unknown) => ({',
    '    name: "quirky-api",',
    '    chat: async (messages: AuthoredChatMessage[], tools?: unknown, options?: AuthoredChatOptions): Promise<AuthoredLlmResponse> => {',
    '      const apiKey = process.env["' + apiKeyEnv + '"] ?? "";',
    '      const response = await fetch("' + baseUrl + '", {',
    '        method: "POST",',
    '        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },',
    '        body: JSON.stringify({ input: messages[messages.length - 1]?.content ?? "ping" }),',
    '        signal: options?.signal,',
    '      });',
    '      if (!response.ok) {',
    '        throw new Error(`probe-status:${String(response.status)} ${await response.text()}`);',
    '      }',
    '      const payload: unknown = await response.json();',
    '      const record = payload as { result?: { text?: unknown } };',
    '      if (typeof record.result?.text !== "string") {',
    '        throw new Error("probe-envelope:missing result.text");',
    '      }',
    '      return { content: record.result.text, toolCalls: [], finishReason: "stop", tokens: { input: 1, output: 1 } };',
    '    },',
    '  }),',
    '};',
    '',
    'export const create = providerPlugin.create;',
  ].join('\n');
}

const BROKEN_SOURCE = 'export const providerPlugin = { manifest: {}, create: () => null as never };';

function makeTempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-authoring-'));
}

describe('ProviderAuthoringService', () => {
  let fixture: FixtureServer;

  beforeAll(() => {
    process.env.ALLOW_PRIVATE_PROVIDER_TARGETS = 'true';
  });

  afterAll(() => {
    delete process.env.ALLOW_PRIVATE_PROVIDER_TARGETS;
  });

  beforeEach(async () => {
    fixture = await startFixtureServer();
  });

  afterEach(async () => {
    await fixture.close();
  });

  it('iterates: broken gate on attempt 1, green harness registers on attempt 2', async () => {
    process.env.ZAVORTH_TEST_QUIRKY_KEY = 'test-secret-value';
    const root = makeTempRoot();
    const sources = [BROKEN_SOURCE, goodSource(fixture.baseUrl, 'ZAVORTH_TEST_QUIRKY_KEY')];
    const prompts: ChatMessage[][] = [];
    const service = new ProviderAuthoringService({
      llmChat: async (messages) => {
        prompts.push(messages);
        return 'Here is the plugin:\n```ts\n' + (sources.shift() ?? BROKEN_SOURCE) + '\n```';
      },
    });

    const result = await service.authorProvider({
      providerId: 'quirky-api',
      baseUrl: fixture.baseUrl,
      apiKeyEnv: 'ZAVORTH_TEST_QUIRKY_KEY',
      defaultModel: 'quirky-mini',
      docs: DOCS,
      targetDir: path.join(root, 'quirky-api'),
    });

    expect(result.registered).toBe(true);
    expect(result.harnessReport?.allPassed).toBe(true);
    expect(result.message).toContain('2 iteration');
    expect(prompts).toHaveLength(2);

    expect(fs.existsSync(result.manifestPath)).toBe(true);
    expect(fs.existsSync(result.entrypointPath)).toBe(true);
    expect(fs.existsSync(path.join(result.pluginDir, 'authoring-receipt.json'))).toBe(true);
    const receipt = JSON.parse(fs.readFileSync(path.join(result.pluginDir, 'authoring-receipt.json'), 'utf8')) as {
      docsHash: string;
      iterations: unknown[];
    };
    expect(receipt.docsHash).toMatch(/^[a-f0-9]{64}$/);
    expect(receipt.iterations).toHaveLength(2);
    expect(fs.existsSync(path.join(root, '.authoring'))).toBe(false);

    const load = await loadDiskProviderPlugins(root);
    expect(load.loaded).toContain('quirky-api');

    delete process.env.ZAVORTH_TEST_QUIRKY_KEY;
  }, 90_000);

  it('fails closed when the live harness keeps failing: no registration, no files', async () => {
    process.env.ZAVORTH_TEST_QUIRKY_KEY = 'wrong-value';
    const root = makeTempRoot();
    const service = new ProviderAuthoringService({
      llmChat: async () => '```ts\n' + goodSource('http://127.0.0.1:1', 'ZAVORTH_TEST_QUIRKY_KEY') + '\n```',
    });

    const result = await service.authorProvider({
      providerId: 'quirky-api',
      baseUrl: 'http://127.0.0.1:1',
      apiKeyEnv: 'ZAVORTH_TEST_QUIRKY_KEY',
      defaultModel: 'quirky-mini',
      docs: DOCS,
      targetDir: path.join(root, 'quirky-api'),
      maxIterations: 2,
    });

    expect(result.registered).toBe(false);
    expect(result.harnessReport?.allPassed).toBe(false);
    expect(result.message).toContain('exhausted');
    expect(fs.existsSync(path.join(root, 'quirky-api'))).toBe(false);
    delete process.env.ZAVORTH_TEST_QUIRKY_KEY;
  }, 90_000);

  it('never leaks the secret value into prompts — only the env variable name', async () => {
    process.env.ZAVORTH_TEST_QUIRKY_KEY = 'super-secret-value-xyz';
    const root = makeTempRoot();
    const prompts: ChatMessage[][] = [];
    const service = new ProviderAuthoringService({
      llmChat: async (messages) => {
        prompts.push(messages);
        return '```ts\n' + goodSource(fixture.baseUrl, 'ZAVORTH_TEST_QUIRKY_KEY') + '\n```';
      },
    });

    const result = await service.authorProvider({
      providerId: 'quirky-api',
      baseUrl: fixture.baseUrl,
      apiKeyEnv: 'ZAVORTH_TEST_QUIRKY_KEY',
      defaultModel: 'quirky-mini',
      docs: DOCS,
      targetDir: path.join(root, 'quirky-api'),
    });

    expect(result.registered).toBe(true);
    const promptText = prompts.flat().map((message) => message.content ?? '').join('\n');
    expect(promptText).toContain('ZAVORTH_TEST_QUIRKY_KEY');
    expect(promptText).not.toContain('super-secret-value-xyz');
    const pluginSource = fs.readFileSync(result.entrypointPath, 'utf8');
    expect(pluginSource).not.toContain('super-secret-value-xyz');
    delete process.env.ZAVORTH_TEST_QUIRKY_KEY;
  }, 90_000);

  it('rejects answers without a fenced TypeScript block', async () => {
    const root = makeTempRoot();
    const service = new ProviderAuthoringService({
      llmChat: async () => 'I could not produce the plugin.',
    });

    const result = await service.authorProvider({
      providerId: 'quirky-api',
      baseUrl: fixture.baseUrl,
      defaultModel: 'quirky-mini',
      targetDir: path.join(root, 'quirky-api'),
      maxIterations: 2,
    });

    expect(result.registered).toBe(false);
    expect(result.message).toContain('without a green harness');
    expect(fs.existsSync(path.join(root, 'quirky-api'))).toBe(false);
  }, 30_000);

  it('throws a typed error when providerId is empty', async () => {
    const service = new ProviderAuthoringService({
      llmChat: async () => '```ts\nexport const providerPlugin = 1;\n```',
    });
    await expect(
      service.authorProvider({
        providerId: '',
        baseUrl: 'http://localhost',
        defaultModel: 'm1',
      }),
    ).rejects.toThrow('providerId is required');
  });
});
