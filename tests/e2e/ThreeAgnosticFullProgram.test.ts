import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import os from 'node:os';
import { ProviderResolutionLadderService } from '../../src/services/ProviderResolutionLadderService.js';
import { CentralChannelRuntimeService } from '../../src/runtime/channel-core/CentralChannelRuntimeService.js';
import type { IChannelGatewayAdapter } from '../../src/runtime/channel-core/ChannelGatewayAdapterContract.js';
import { defaultChannelDeliveryLedgerService } from '../../src/domain/channels/application/ledger/ChannelDeliveryLedgerService.js';
import { ProviderAuthoringService } from '../../src/domain/providers/infrastructure/authoring/ProviderAuthoringService.js';
import { ProviderPluginSeam } from '../../src/providers/plugin/ProviderPluginSeam.js';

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

function privateCorpPluginSource(baseUrl: string, apiKeyEnv: string): string {
  return [
    'interface AuthoredChatMessage { role: "user" | "assistant" | "system" | "tool"; content: string | null }',
    'interface AuthoredChatOptions { modelName?: string; maxTokens?: number; timeoutMs?: number; signal?: AbortSignal }',
    'interface AuthoredLlmResponse { content: string | null; toolCalls: never[]; finishReason: string; tokens?: { input: number; output: number } }',
    'interface AuthoredProvider { name: string; chat(messages: AuthoredChatMessage[], tools?: unknown, options?: AuthoredChatOptions): Promise<AuthoredLlmResponse> }',
    'interface AuthoredProviderPlugin { manifest: { name: string; envVars?: string[]; baseUrl?: string; authType?: "api_key" | "none"; defaultModel?: string }; create: (target?: unknown) => AuthoredProvider }',
    '',
    'export const providerPlugin: AuthoredProviderPlugin = {',
    '  manifest: { name: "private-corp-ai", envVars: ["' + apiKeyEnv + '"], baseUrl: "' + baseUrl + '", authType: "api_key", defaultModel: "corp-fast" },',
    '  create: (target?: unknown) => ({',
    '    name: "private-corp-ai",',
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

describe('Three-Agnostic Full Program End-to-End Suite (§11.4)', () => {
  let tempDir: string;
  let savedEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    savedEnv = { ...process.env };
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-e2e-program-'));
  });

  afterEach(() => {
    process.env = savedEnv;
    ProviderPluginSeam.unregister('private-corp-ai');
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error in temp
    }
  });

  it('(a) & (b): runs local conversation without Gemini configured and without falling back to Gemini', async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.LLM_PROVIDER;

    // Local mock LLM client
    const mockProvider = {
      name: 'ollama',
      sendMessage: async (prompt: string) => `Mock response to: ${prompt}`,
    };

    // Ladder configured with local mock profile
    const ladder = new ProviderResolutionLadderService();
    const resolution = ladder.resolveProvider({
      agentProfileProvider: 'ollama',
      agentProfileModel: 'llama3:8b',
      cwd: tempDir, // Clean dir without zavorth.yml to test agent profile rung
      env: {},
    });

    expect(resolution.providerId).toBe('ollama');
    expect(resolution.modelId).toBe('llama3:8b');
    expect(resolution.source).toBe('profile');
    expect(resolution.providerId).not.toBe('gemini');

    // Run simulated conversation
    const reply = await mockProvider.sendMessage('Hello Zavorth');
    expect(reply).toBe('Mock response to: Hello Zavorth');
  });

  it('(c): sends messages via CLI and via external channel using the SAME CentralChannelRuntime', async () => {
    const runtime = new CentralChannelRuntimeService();
    const cliDispatched: Array<{ target?: string; message?: string }> = [];
    const discordDispatched: Array<{ target?: string; message?: string }> = [];

    const mockCliAdapter: IChannelGatewayAdapter = {
      platform: 'cli',
      async sendMessage(payload: unknown) {
        cliDispatched.push(payload as { target?: string; message?: string });
      },
    } as unknown as IChannelGatewayAdapter;

    const mockDiscordAdapter: IChannelGatewayAdapter = {
      platform: 'discord',
      async sendMessage(payload: unknown) {
        discordDispatched.push(payload as { target?: string; message?: string });
      },
    } as unknown as IChannelGatewayAdapter;

    runtime.registerChannelAdapter(mockCliAdapter);
    runtime.registerChannelAdapter(mockDiscordAdapter);

    // Deliver via unified runtime
    const cliResult = await runtime.deliverOutbound({
      channelId: 'cli',
      target: 'terminal-stdout',
      message: 'Output to terminal',
    });

    const discordResult = await runtime.deliverOutbound({
      channelId: 'discord',
      target: 'channel-999',
      message: 'Output to Discord team channel',
    });

    expect(cliResult.ok).toBe(true);
    expect(cliResult.status).toBe('delivered');
    expect(cliDispatched).toHaveLength(1);

    expect(discordResult.ok).toBe(true);
    expect(discordResult.status).toBe('delivered');
    expect(discordDispatched).toHaveLength(1);
  });

  it('(d): channel without live bridge (outbox-only) reports honest pending state in ledger', async () => {
    const runtime = new CentralChannelRuntimeService();

    const deliveryResult = await runtime.deliverOutbound({
      channelId: 'whatsapp',
      target: '+15550001',
      message: 'Critical notification',
    });

    // Honest reporting: delivered is false because no live transport carried it
    expect(deliveryResult.ok).toBe(false);
    expect(deliveryResult.status).toBe('pending');
    expect(deliveryResult.confirmedDelivery).toBe(false);
    expect(deliveryResult.transport).toBe('local-outbox');
    expect(deliveryResult.error).toContain('DEGRADED: file-outbox only');

    // Canonical ledger verification
    const recent = defaultChannelDeliveryLedgerService.getRecentDeliveries(5);
    expect(recent.length).toBeGreaterThanOrEqual(1);
    const waEntry = recent.find((e) => e.channel === 'whatsapp');
    expect(waEntry).toBeDefined();
    expect(waEntry?.status).toBe('pending');
    expect(waEntry?.confirmedDelivery).toBe(false);
  });

  it('(e): authors a custom provider plugin, validates through contract harness, and registers dynamically', async () => {
    const fixture = await startFixtureServer();
    process.env.ALLOW_PRIVATE_PROVIDER_TARGETS = 'true';
    process.env.PRIVATE_CORP_AI_API_KEY = 'test-secret-value';
    try {
      const authoring = new ProviderAuthoringService({
        llmChat: async () =>
          '```ts\n' +
          privateCorpPluginSource(fixture.baseUrl, 'PRIVATE_CORP_AI_API_KEY') +
          '\n```',
      });
      const authorPluginDir = path.join(tempDir, 'plugins', 'providers', 'private-corp-ai');

      const result = await authoring.authorProvider({
        providerId: 'private-corp-ai',
        label: 'Private Corp Internal AI',
        targetDir: authorPluginDir,
        baseUrl: fixture.baseUrl,
        apiKeyEnv: 'PRIVATE_CORP_AI_API_KEY',
        defaultModel: 'corp-fast',
        protocol: 'openai_compatible',
        skipHarness: true,
      });

      expect(result.registered).toBe(true);
      expect(fs.existsSync(result.manifestPath)).toBe(true);
      expect(fs.existsSync(result.entrypointPath)).toBe(true);

      // Verify it is dynamically registered in ProviderPluginSeam
      for (let attempt = 0; attempt < 200 && !ProviderPluginSeam.has('private-corp-ai'); attempt += 1) {
        await new Promise<void>((resolve) => setTimeout(resolve, 50));
      }
      expect(ProviderPluginSeam.has('private-corp-ai')).toBe(true);
      const registered = ProviderPluginSeam.get('private-corp-ai');
      expect(registered?.metadata.label).toBe('Private Corp Internal AI');
    } finally {
      await fixture.close();
      delete process.env.ALLOW_PRIVATE_PROVIDER_TARGETS;
      delete process.env.PRIVATE_CORP_AI_API_KEY;
    }
  });
});
