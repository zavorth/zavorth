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

import { ProviderAuthoringService } from '../../../../../src/domain/providers/infrastructure/authoring/ProviderAuthoringService.js';
import { loadDiskProviderPlugins } from '../../../../../src/domain/providers/infrastructure/plugins/PluginLoader.js';
import type { ChatMessage } from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

interface FixtureServer {
  baseUrl: string;
  /** PID reported by the plugin that last called the server. */
  lastPluginPid: () => string | null;
  close(): Promise<void>;
}

async function startFixtureServer(): Promise<FixtureServer> {
  let pluginPid: string | null = null;
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const auth = String(req.headers.authorization || '');
      if (!auth.startsWith('Bearer ') || auth.length <= 'Bearer '.length) {
        res.writeHead(401, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'unauthorized' }));
        return;
      }
      const reportedPid = req.headers['x-plugin-pid'];
      if (typeof reportedPid === 'string' && reportedPid.length > 0) {
        pluginPid = reportedPid;
      }
      // The streaming endpoint speaks real chunked SSE, so the contract
      // harness proves the plugin consumes an event stream instead of a
      // buffered JSON body.
      if (String(req.url || '').includes('/stream')) {
        res.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
        });
        res.write('data: {"delta":"po"}\n\n');
        res.write('data: {"delta":"ng"}\n\n');
        res.write('data: {"done":true}\n\n');
        res.end();
        return;
      }
      if (String(req.url || '').includes('/models')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ models: [{ id: 'quirky-mini' }] }));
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
    lastPluginPid: () => pluginPid,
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
  'GET /stream returns a text/event-stream with {"delta":"..."} chunks and a final {"done":true}.',
  'GET /models returns {"models":[{"id":"quirky-mini"}]}.',
  'Model id: quirky-mini',
].join('\n');

function goodSource(baseUrl: string, apiKeyEnv: string, options?: { streaming?: boolean }): string {
  const withStreaming = options?.streaming !== false;
  const streamChatBlock = withStreaming
    ? [
      '    streamChat: async function* (messages: AuthoredChatMessage[], tools?: unknown, options?: AuthoredChatOptions): AsyncIterable<AuthoredStreamEvent> {',
      '      const apiKey = process.env["' + apiKeyEnv + '"] ?? "";',
      '      const response = await fetch("' + baseUrl + '/stream", {',
      '        headers: { authorization: `Bearer ${apiKey}` },',
      '        signal: options?.signal,',
      '      });',
      '      if (!response.ok) {',
      '        throw new Error(`probe-stream-status:${String(response.status)}`);',
      '      }',
      '      yield { type: "start" };',
      '      const reader = response.body?.getReader();',
      '      const decoder = new TextDecoder();',
      '      let accumulated = "";',
      '      while (reader) {',
      '        const chunk = await reader.read();',
      '        if (chunk.done) break;',
      '        const text = decoder.decode(chunk.value, { stream: true });',
      '        for (const line of text.split("\\n")) {',
      '          if (!line.startsWith("data: ")) continue;',
      '          const payload = JSON.parse(line.slice(6)) as { delta?: string; done?: boolean };',
      '          if (typeof payload.delta === "string") {',
      '            accumulated += payload.delta;',
      '            yield { type: "delta", delta: payload.delta, accumulated };',
      '          }',
      '        }',
      '      }',
      '      yield { type: "done", accumulated, done: true };',
      '    },',
    ]
    : [];

  return [
    'interface AuthoredChatMessage { role: "user" | "assistant" | "system" | "tool"; content: string | null }',
    'interface AuthoredChatOptions { modelName?: string; maxTokens?: number; timeoutMs?: number; signal?: AbortSignal }',
    'interface AuthoredToolCall { id: string; name: string; arguments: Record<string, unknown> }',
    'interface AuthoredLlmResponse { content: string | null; toolCalls: AuthoredToolCall[]; finishReason: string; tokens?: { input: number; output: number } }',
    'interface AuthoredStreamEvent { type: "start" | "delta" | "done"; delta?: string; accumulated?: string; done?: boolean }',
    'interface AuthoredProvider {',
    '  name: string;',
    '  chat(messages: AuthoredChatMessage[], tools?: unknown, options?: AuthoredChatOptions): Promise<AuthoredLlmResponse>;',
    '  streamChat?(messages: AuthoredChatMessage[], tools?: unknown, options?: AuthoredChatOptions): AsyncIterable<AuthoredStreamEvent>;',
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
    '        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}`, "x-plugin-pid": String(process.pid) },',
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
    '      const wantsTool = Array.isArray(tools) && tools.length > 0;',
    '      return {',
    '        content: wantsTool ? null : record.result.text,',
    '        toolCalls: wantsTool ? [{ id: "call-1", name: "get_weather", arguments: { location: "Tokyo" } }] : [],',
    '        finishReason: "stop",',
    '        tokens: { input: 1, output: 1 },',
    '      };',
    '    },',
    ...streamChatBlock,
    '  }),',
    '};',
    '',
    'export const create = providerPlugin.create;',
  ].join('\n');
}

const BROKEN_SOURCE = 'export const providerPlugin = { manifest: {}, create: () => null as never };';

/** In-memory approval port: grants are explicit, like an operator decision. */
function makeFakeApprovalPort() {
  const granted = new Set<string>();
  let counter = 0;
  return {
    grant(approvalId: string): void {
      granted.add(approvalId);
    },
    port: {
      requestApproval(): string {
        counter += 1;
        return `approval-${counter}`;
      },
      isApproved(approvalId: string): boolean {
        return granted.has(approvalId);
      },
    },
  };
}

/** In-memory budget port: reports the usage and can be exhausted on demand. */
function makeFakeBudgetPort(effectiveMaxCents: number) {
  let spentCents = 0;
  return {
    port: {
      effectiveMaxCents,
      recordUsage(usage: { inputTokens: number; outputTokens: number }): number {
        spentCents += usage.inputTokens + usage.outputTokens;
        return spentCents;
      },
      isExhausted(): boolean {
        return spentCents >= effectiveMaxCents;
      },
    },
  };
}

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

  it('iterates: broken gate on attempt 1, green harness drafts on attempt 2 and waits for approval', async () => {
    process.env.ZAVORTH_TEST_QUIRKY_KEY = 'test-secret-value';
    const root = makeTempRoot();
    const sources = [BROKEN_SOURCE, goodSource(fixture.baseUrl, 'ZAVORTH_TEST_QUIRKY_KEY')];
    const prompts: ChatMessage[][] = [];
    const service = new ProviderAuthoringService({
      llmChat: async (messages) => {
        prompts.push(messages);
        return { source: 'Here is the plugin:\n```ts\n' + (sources.shift() ?? BROKEN_SOURCE) + '\n```' };
      },
      approval: makeFakeApprovalPort().port,
    });

    const result = await service.authorProvider({
      providerId: 'quirky-api',
      baseUrl: fixture.baseUrl,
      apiKeyEnv: 'ZAVORTH_TEST_QUIRKY_KEY',
      defaultModel: 'quirky-mini',
      docs: DOCS,
      targetDir: path.join(root, 'quirky-api'),
    });

    expect(result.outcome).toBe('awaiting_approval');
    expect(result.registered).toBe(false);
    expect(result.harnessReport?.allPassed).toBe(true);
    expect(result.approvalId).toBeTruthy();
    expect(prompts).toHaveLength(2);

    // The artifact is drafted in the candidate directory, not published.
    expect(fs.existsSync(result.manifestPath)).toBe(true);
    expect(fs.existsSync(result.entrypointPath)).toBe(true);
    expect(fs.existsSync(path.join(result.candidateDir, 'authoring-receipt.json'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'quirky-api'))).toBe(false);

    const receipt = JSON.parse(fs.readFileSync(path.join(result.candidateDir, 'authoring-receipt.json'), 'utf8')) as {
      docsHash: string;
      iterations: unknown[];
    };
    expect(receipt.docsHash).toMatch(/^[a-f0-9]{64}$/);
    expect(receipt.iterations).toHaveLength(2);

    delete process.env.ZAVORTH_TEST_QUIRKY_KEY;
  }, 90_000);

  it('publishes the drafted provider only after the approval is granted', async () => {
    process.env.ZAVORTH_TEST_QUIRKY_KEY = 'test-secret-value';
    const root = makeTempRoot();
    const approval = makeFakeApprovalPort();
    const service = new ProviderAuthoringService({
      llmChat: async () => ({ source: '```ts\n' + goodSource(fixture.baseUrl, 'ZAVORTH_TEST_QUIRKY_KEY') + '\n```' }),
      approval: approval.port,
    });

    const drafted = await service.authorProvider({
      providerId: 'quirky-api',
      baseUrl: fixture.baseUrl,
      apiKeyEnv: 'ZAVORTH_TEST_QUIRKY_KEY',
      defaultModel: 'quirky-mini',
      docs: DOCS,
      targetDir: path.join(root, 'quirky-api'),
    });
    expect(drafted.approvalId).toBeTruthy();

    // Without the approval, activation is refused.
    await expect(service.activateAuthoredProvider({
      providerId: 'quirky-api',
      approvalId: 'approval-not-granted',
      pluginDir: path.join(root, 'quirky-api'),
    })).rejects.toThrow('was not granted');

    approval.grant(drafted.approvalId as string);
    const activated = await service.activateAuthoredProvider({
      providerId: 'quirky-api',
      approvalId: drafted.approvalId as string,
      pluginDir: path.join(root, 'quirky-api'),
    });

    expect(activated.registered).toBe(true);
    expect(fs.existsSync(path.join(root, 'quirky-api', 'manifest.json'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'quirky-api', 'index.cjs'))).toBe(true);

    const load = await loadDiskProviderPlugins(root);
    expect(load.loaded).toContain('quirky-api');

    delete process.env.ZAVORTH_TEST_QUIRKY_KEY;
  }, 90_000);

  it('declares the sandbox profile and the capabilities in the drafted manifest', async () => {
    process.env.ZAVORTH_TEST_QUIRKY_KEY = 'test-secret-value';
    const root = makeTempRoot();
    const service = new ProviderAuthoringService({
      llmChat: async () => ({ source: '```ts\n' + goodSource(fixture.baseUrl, 'ZAVORTH_TEST_QUIRKY_KEY') + '\n```' }),
      approval: makeFakeApprovalPort().port,
    });

    const drafted = await service.authorProvider({
      providerId: 'quirky-api',
      baseUrl: fixture.baseUrl,
      apiKeyEnv: 'ZAVORTH_TEST_QUIRKY_KEY',
      defaultModel: 'quirky-mini',
      docs: DOCS,
      targetDir: path.join(root, 'quirky-api'),
    });

    const manifest = JSON.parse(fs.readFileSync(drafted.manifestPath, 'utf8')) as {
      sandboxProfile?: string;
      permissions?: Array<{ kind: string; scope: string }>;
    };
    // The fixture endpoint lives on the loopback interface, so the plugin is
    // declared as a local runtime instead of a remote API.
    expect(manifest.sandboxProfile).toBe('local-exec');
    expect(manifest.permissions?.map((permission) => `${permission.kind}/${permission.scope}`)).toEqual([
      'network.local/local',
      'secret.read/local',
    ]);

    const candidates = service.listAuthoredCandidates({ providersRoot: root });
    expect(candidates[0]?.sandboxProfile).toBe('local-exec');
    expect(candidates[0]?.permissions.map((permission) => permission.kind)).toEqual([
      'network.local',
      'secret.read',
    ]);

    delete process.env.ZAVORTH_TEST_QUIRKY_KEY;
  }, 90_000);

  it('refuses to publish an artifact whose sandbox declaration is invalid', async () => {
    process.env.ZAVORTH_TEST_QUIRKY_KEY = 'test-secret-value';
    const root = makeTempRoot();
    const approval = makeFakeApprovalPort();
    const service = new ProviderAuthoringService({
      llmChat: async () => ({ source: '```ts\n' + goodSource(fixture.baseUrl, 'ZAVORTH_TEST_QUIRKY_KEY') + '\n```' }),
      approval: approval.port,
    });

    const drafted = await service.authorProvider({
      providerId: 'quirky-api',
      baseUrl: fixture.baseUrl,
      apiKeyEnv: 'ZAVORTH_TEST_QUIRKY_KEY',
      defaultModel: 'quirky-mini',
      docs: DOCS,
      targetDir: path.join(root, 'quirky-api'),
    });
    expect(drafted.approvalId).toBeTruthy();

    const manifest = JSON.parse(fs.readFileSync(drafted.manifestPath, 'utf8')) as Record<string, unknown>;
    manifest['sandboxProfile'] = 'not-a-platform-profile';
    fs.writeFileSync(drafted.manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

    approval.grant(drafted.approvalId as string);
    await expect(service.activateAuthoredProvider({
      providerId: 'quirky-api',
      approvalId: drafted.approvalId as string,
      pluginDir: path.join(root, 'quirky-api'),
    })).rejects.toThrow('sandbox declaration is invalid');

    // Nothing reached the providers root: the artifact stays unpublished.
    expect(fs.existsSync(path.join(root, 'quirky-api', 'manifest.json'))).toBe(false);

    delete process.env.ZAVORTH_TEST_QUIRKY_KEY;
  }, 90_000);

  it('verifies the authored plugin in a separate process, not in the runtime process', async () => {
    process.env.ZAVORTH_TEST_QUIRKY_KEY = 'test-secret-value';
    const root = makeTempRoot();
    const service = new ProviderAuthoringService({
      llmChat: async () => ({ source: '```ts\n' + goodSource(fixture.baseUrl, 'ZAVORTH_TEST_QUIRKY_KEY') + '\n```' }),
    });

    const result = await service.authorProvider({
      providerId: 'quirky-api',
      baseUrl: fixture.baseUrl,
      apiKeyEnv: 'ZAVORTH_TEST_QUIRKY_KEY',
      defaultModel: 'quirky-mini',
      docs: DOCS,
      targetDir: path.join(root, 'quirky-api'),
    });

    expect(result.outcome).toBe('awaiting_approval');
    // The plugin reported the process it ran in: it must not be this one.
    const reportedPid = fixture.lastPluginPid();
    expect(reportedPid).toBeTruthy();
    expect(Number(reportedPid)).not.toBe(process.pid);

    delete process.env.ZAVORTH_TEST_QUIRKY_KEY;
  }, 90_000);

  it('keeps the rollback archive when a later draft fails', async () => {
    process.env.ZAVORTH_TEST_QUIRKY_KEY = 'test-secret-value';
    const root = makeTempRoot();
    const pluginDir = path.join(root, 'quirky-api');
    const archivedDir = path.join(root, '.authoring', 'quirky-api', 'previous');
    fs.mkdirSync(archivedDir, { recursive: true });
    fs.writeFileSync(
      path.join(archivedDir, 'manifest.json'),
      JSON.stringify({ id: 'quirky-api', main: 'index.cjs', version: 'archived-v1' }),
      'utf8',
    );

    // A draft that never converges.
    const service = new ProviderAuthoringService({
      llmChat: async () => ({ source: '```ts\n' + goodSource('http://127.0.0.1:1', 'ZAVORTH_TEST_QUIRKY_KEY') + '\n```' }),
    });
    const result = await service.authorProvider({
      providerId: 'quirky-api',
      baseUrl: 'http://127.0.0.1:1',
      apiKeyEnv: 'ZAVORTH_TEST_QUIRKY_KEY',
      defaultModel: 'quirky-mini',
      docs: DOCS,
      targetDir: pluginDir,
      maxIterations: 1,
    });
    expect(result.outcome).toBe('failed');

    // The archived version is the rollback target: a failed draft must not
    // destroy it.
    expect(fs.existsSync(path.join(archivedDir, 'manifest.json'))).toBe(true);

    delete process.env.ZAVORTH_TEST_QUIRKY_KEY;
  }, 90_000);

  it('serializes concurrent publications and keeps the rollback archive coherent', async () => {
    process.env.ZAVORTH_TEST_QUIRKY_KEY = 'test-secret-value';
    const root = makeTempRoot();
    const pluginDir = path.join(root, 'quirky-api');
    fs.mkdirSync(pluginDir, { recursive: true });
    fs.writeFileSync(
      path.join(pluginDir, 'manifest.json'),
      JSON.stringify({ id: 'quirky-api', main: 'index.cjs', version: 'published-v1' }),
      'utf8',
    );
    fs.writeFileSync(path.join(pluginDir, 'index.cjs'), '// published v1\n', 'utf8');

    const approval = makeFakeApprovalPort();
    const service = new ProviderAuthoringService({
      llmChat: async () => ({ source: '```ts\n' + goodSource(fixture.baseUrl, 'ZAVORTH_TEST_QUIRKY_KEY') + '\n```' }),
      approval: approval.port,
    });

    const drafted = await service.authorProvider({
      providerId: 'quirky-api',
      baseUrl: fixture.baseUrl,
      apiKeyEnv: 'ZAVORTH_TEST_QUIRKY_KEY',
      defaultModel: 'quirky-mini',
      docs: DOCS,
      targetDir: pluginDir,
    });
    approval.grant(drafted.approvalId as string);

    // Two approvals at the same time: the archive and the promotion must not
    // interleave, so the rollback target stays the published version.
    const [first, second] = await Promise.all([
      service.activateAuthoredProvider({ providerId: 'quirky-api', approvalId: drafted.approvalId as string, pluginDir }),
      service.activateAuthoredProvider({ providerId: 'quirky-api', approvalId: drafted.approvalId as string, pluginDir }),
    ]);
    expect(first.registered).toBe(true);
    expect(second.registered).toBe(true);

    // The live artifact is coherent.
    const liveManifest = JSON.parse(fs.readFileSync(path.join(pluginDir, 'manifest.json'), 'utf8')) as { id: string };
    expect(liveManifest.id).toBe('quirky-api');

    // The rollback archive is a complete version, never a partial copy.
    const archivedManifestPath = path.join(root, '.authoring', 'quirky-api', 'previous', 'manifest.json');
    expect(fs.existsSync(archivedManifestPath)).toBe(true);
    const archivedManifest = JSON.parse(fs.readFileSync(archivedManifestPath, 'utf8')) as { id: string };
    expect(archivedManifest.id).toBe('quirky-api');

    // No staging leftovers.
    const leftovers = fs.readdirSync(root).filter((entry) => entry.startsWith('.publish-') || entry.startsWith('.rollback-'));
    expect(leftovers).toEqual([]);

    delete process.env.ZAVORTH_TEST_QUIRKY_KEY;
  }, 90_000);

  it('restores the archived version when a publication was interrupted', async () => {
    process.env.ZAVORTH_TEST_QUIRKY_KEY = 'test-secret-value';
    const root = makeTempRoot();
    const pluginDir = path.join(root, 'quirky-api');
    // An interrupted publication: the live directory is gone, the archived
    // version survived.
    const archivedDir = path.join(root, '.authoring', 'quirky-api', 'previous');
    fs.mkdirSync(archivedDir, { recursive: true });
    fs.writeFileSync(
      path.join(archivedDir, 'manifest.json'),
      JSON.stringify({ id: 'quirky-api', main: 'index.cjs', version: 'archived-v1' }),
      'utf8',
    );
    fs.writeFileSync(path.join(archivedDir, 'index.cjs'), '// archived v1\n', 'utf8');
    expect(fs.existsSync(pluginDir)).toBe(false);

    const approval = makeFakeApprovalPort();
    const service = new ProviderAuthoringService({
      llmChat: async () => ({ source: '```ts\n' + goodSource(fixture.baseUrl, 'ZAVORTH_TEST_QUIRKY_KEY') + '\n```' }),
      approval: approval.port,
    });

    const drafted = await service.authorProvider({
      providerId: 'quirky-api',
      baseUrl: fixture.baseUrl,
      apiKeyEnv: 'ZAVORTH_TEST_QUIRKY_KEY',
      defaultModel: 'quirky-mini',
      docs: DOCS,
      targetDir: pluginDir,
    });
    approval.grant(drafted.approvalId as string);

    await service.activateAuthoredProvider({
      providerId: 'quirky-api',
      approvalId: drafted.approvalId as string,
      pluginDir,
    });

    // The new version is live and the interrupted state left no gap.
    expect(fs.existsSync(path.join(pluginDir, 'manifest.json'))).toBe(true);
    const liveManifest = JSON.parse(fs.readFileSync(path.join(pluginDir, 'manifest.json'), 'utf8')) as { id: string };
    expect(liveManifest.id).toBe('quirky-api');

    delete process.env.ZAVORTH_TEST_QUIRKY_KEY;
  }, 90_000);

  it('rolls back to the archived version when a published provider is replaced', async () => {
    process.env.ZAVORTH_TEST_QUIRKY_KEY = 'test-secret-value';
    const root = makeTempRoot();
    const pluginDir = path.join(root, 'quirky-api');
    fs.mkdirSync(pluginDir, { recursive: true });
    fs.writeFileSync(path.join(pluginDir, 'manifest.json'), JSON.stringify({ id: 'quirky-api', main: 'index.cjs' }), 'utf8');
    fs.writeFileSync(path.join(pluginDir, 'index.cjs'), '// previous version\n', 'utf8');

    const approval = makeFakeApprovalPort();
    const service = new ProviderAuthoringService({
      llmChat: async () => ({ source: '```ts\n' + goodSource(fixture.baseUrl, 'ZAVORTH_TEST_QUIRKY_KEY') + '\n```' }),
      approval: approval.port,
    });

    const drafted = await service.authorProvider({
      providerId: 'quirky-api',
      baseUrl: fixture.baseUrl,
      apiKeyEnv: 'ZAVORTH_TEST_QUIRKY_KEY',
      defaultModel: 'quirky-mini',
      docs: DOCS,
      targetDir: pluginDir,
    });
    approval.grant(drafted.approvalId as string);
    await service.activateAuthoredProvider({
      providerId: 'quirky-api',
      approvalId: drafted.approvalId as string,
      pluginDir,
    });
    expect(fs.readFileSync(path.join(pluginDir, 'index.cjs'), 'utf8')).not.toContain('previous version');

    const rolled = await service.rollbackAuthoredProvider({ providerId: 'quirky-api', pluginDir });
    expect(rolled.registered).toBe(true);
    expect(fs.readFileSync(path.join(pluginDir, 'index.cjs'), 'utf8')).toContain('previous version');

    delete process.env.ZAVORTH_TEST_QUIRKY_KEY;
  }, 90_000);

  it('fails closed when the authored plugin cannot stream: the streaming gate is mandatory', async () => {
    process.env.ZAVORTH_TEST_QUIRKY_KEY = 'test-secret-value';
    const root = makeTempRoot();
    const service = new ProviderAuthoringService({
      llmChat: async () => ({ source: '```ts\n' + goodSource(fixture.baseUrl, 'ZAVORTH_TEST_QUIRKY_KEY', { streaming: false }) + '\n```' }),
    });

    const result = await service.authorProvider({
      providerId: 'quirky-api',
      baseUrl: fixture.baseUrl,
      apiKeyEnv: 'ZAVORTH_TEST_QUIRKY_KEY',
      defaultModel: 'quirky-mini',
      docs: DOCS,
      targetDir: path.join(root, 'quirky-api'),
      maxIterations: 1,
    });

    expect(result.registered).toBe(false);
    expect(result.harnessReport?.allPassed).toBe(false);
    const streamCheck = result.harnessReport?.checks.find((check) => check.id === 'stream_chat');
    expect(streamCheck?.passed).toBe(false);
    expect(streamCheck?.error).toContain('streamChat');
    // Nothing is published when the contract gate fails.
    expect(fs.existsSync(path.join(root, 'quirky-api'))).toBe(false);

    delete process.env.ZAVORTH_TEST_QUIRKY_KEY;
  }, 90_000);

  it('fails closed when the live harness keeps failing: no registration, no files', async () => {
    process.env.ZAVORTH_TEST_QUIRKY_KEY = 'wrong-value';
    const root = makeTempRoot();
    const service = new ProviderAuthoringService({
      llmChat: async () => ({ source: '```ts\n' + goodSource('http://127.0.0.1:1', 'ZAVORTH_TEST_QUIRKY_KEY') + '\n```' }),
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

  it('stops the drafting loop when the budget is exhausted, and publishes nothing', async () => {
    process.env.ZAVORTH_TEST_QUIRKY_KEY = 'test-secret-value';
    const root = makeTempRoot();
    const budget = makeFakeBudgetPort(10);
    const service = new ProviderAuthoringService({
      llmChat: async () => ({
        source: '```ts\n' + goodSource(fixture.baseUrl, 'ZAVORTH_TEST_QUIRKY_KEY') + '\n```',
        usage: { inputTokens: 6, outputTokens: 6 },
      }),
      approval: makeFakeApprovalPort().port,
      budget: budget.port,
    });

    const result = await service.authorProvider({
      providerId: 'quirky-api',
      baseUrl: fixture.baseUrl,
      apiKeyEnv: 'ZAVORTH_TEST_QUIRKY_KEY',
      defaultModel: 'quirky-mini',
      docs: DOCS,
      targetDir: path.join(root, 'quirky-api'),
    });

    expect(result.outcome).toBe('failed');
    expect(result.message).toContain('budget');
    expect(result.registered).toBe(false);
    expect(fs.existsSync(path.join(root, 'quirky-api'))).toBe(false);

    delete process.env.ZAVORTH_TEST_QUIRKY_KEY;
  }, 90_000);

  it('fails closed when a drafting turn cannot be priced', async () => {
    process.env.ZAVORTH_TEST_QUIRKY_KEY = 'test-secret-value';
    const root = makeTempRoot();
    const service = new ProviderAuthoringService({
      llmChat: async () => ({
        source: '```ts\n' + goodSource(fixture.baseUrl, 'ZAVORTH_TEST_QUIRKY_KEY') + '\n```',
        usage: { inputTokens: 6, outputTokens: 6 },
      }),
      approval: makeFakeApprovalPort().port,
      budget: {
        effectiveMaxCents: 100,
        recordUsage: () => null,
        isExhausted: () => true,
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

    expect(result.outcome).toBe('failed');
    expect(result.message).toContain('could not be priced');
    expect(result.registered).toBe(false);
    expect(fs.existsSync(path.join(root, 'quirky-api'))).toBe(false);

    delete process.env.ZAVORTH_TEST_QUIRKY_KEY;
  }, 90_000);

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])(
    'fails closed when a drafting turn reports invalid token usage (%s)',
    async (invalidTokens) => {
      const root = makeTempRoot();
      let budgetWasRecorded = false;
      const service = new ProviderAuthoringService({
        llmChat: async () => ({
          source: '```ts\n' + goodSource(fixture.baseUrl, 'ZAVORTH_TEST_QUIRKY_KEY') + '```',
          usage: { inputTokens: invalidTokens, outputTokens: 1 },
        }),
        budget: {
          effectiveMaxCents: 100,
          recordUsage: () => {
            budgetWasRecorded = true;
            return 0;
          },
          isExhausted: () => false,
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

      expect(result.outcome).toBe('failed');
      expect(result.message).toContain('invalid inputTokens usage');
      expect(result.registered).toBe(false);
      expect(budgetWasRecorded).toBe(false);
    },
  );

  it('never leaks the secret value into prompts — only the env variable name', async () => {
    process.env.ZAVORTH_TEST_QUIRKY_KEY = 'super-secret-value-xyz';
    const root = makeTempRoot();
    const prompts: ChatMessage[][] = [];
    const service = new ProviderAuthoringService({
      llmChat: async (messages) => {
        prompts.push(messages);
        return { source: '```ts\n' + goodSource(fixture.baseUrl, 'ZAVORTH_TEST_QUIRKY_KEY') + '\n```' };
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

    expect(result.outcome).toBe('awaiting_approval');
    expect(result.harnessReport?.allPassed).toBe(true);
    const promptText = prompts.flat().map((message) => message.content ?? '').join('\n');
    expect(promptText).toContain('ZAVORTH_TEST_QUIRKY_KEY');
    expect(promptText).not.toContain('super-secret-value-xyz');
    const pluginSource = fs.readFileSync(result.entrypointPath, 'utf8');
    expect(pluginSource).not.toContain('super-secret-value-xyz');
    // The drafted manifest carries the credential reference, never the key.
    const manifest = fs.readFileSync(result.manifestPath, 'utf8');
    expect(manifest).not.toContain('super-secret-value-xyz');
    delete process.env.ZAVORTH_TEST_QUIRKY_KEY;
  }, 90_000);

  it('rejects answers without a fenced TypeScript block', async () => {
    const root = makeTempRoot();
    const service = new ProviderAuthoringService({
      llmChat: async () => ({ source: 'I could not produce the plugin.' }),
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
      llmChat: async () => ({ source: '```ts\nexport const providerPlugin = 1;\n```' }),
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
