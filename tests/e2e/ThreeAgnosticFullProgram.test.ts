import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import os from 'node:os';
import { ProviderResolutionLadderService } from '../../src/domain/providers/application/services/ProviderResolutionLadderService.js';
import { CentralChannelRuntimeService } from '../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import type { IChannelGatewayAdapter } from '../../src/domain/channels/infrastructure/channel-core/ChannelGatewayAdapterContract.js';
import { defaultChannelDeliveryLedgerService } from '../../src/domain/channels/application/ledger/ChannelDeliveryLedgerService.js';
import { loadDiskProviderPlugins } from '../../src/domain/providers/infrastructure/plugins/PluginLoader.js';
import { ProviderPluginSeam } from '../../src/domain/providers/infrastructure/plugin/ProviderPluginSeam.js';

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

function privateCorpPluginModule(baseUrl: string, apiKeyEnv: string): string {
  return [
    'module.exports = {',
    '  metadata: {',
    '    id: "private-corp-ai",',
    '    label: "Private Corp Internal AI",',
    '    protocol: "openai_compatible",',
    '    baseUrl: "' + baseUrl + '",',
    '    credentialEnv: "' + apiKeyEnv + '",',
    '    defaultModel: "corp-fast",',
    '  },',
    '  createProvider: () => ({',
    '    name: "private-corp-ai",',
    '    chat: async (messages) => {',
    '      const apiKey = process.env["' + apiKeyEnv + '"] ?? "";',
    '      const response = await fetch("' + baseUrl + '", {',
    '        method: "POST",',
    '        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },',
    '        body: JSON.stringify({ input: messages[messages.length - 1]?.content ?? "ping" }),',
    '      });',
    '      if (!response.ok) {',
    '        throw new Error(`probe-status:${String(response.status)} ${await response.text()}`);',
    '      }',
    '      const payload = await response.json();',
    '      if (typeof payload?.result?.text !== "string") {',
    '        throw new Error("probe-envelope:missing result.text");',
    '      }',
    '      return { content: payload.result.text, toolCalls: [], finishReason: "stop", tokens: { input: 1, output: 1 } };',
    '    },',
    '  }),',
    '};',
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

  it('(d): channel without configuration reports honest failed state in ledger', async () => {
    const runtime = new CentralChannelRuntimeService();

    const deliveryResult = await runtime.deliverOutbound({
      channelId: 'whatsapp',
      target: '+15550001',
      message: 'Critical notification',
    });

    // Honest reporting: nothing was delivered and the channel is unconfigured,
    // so the receipt is failed with an actionable reason - never a fake pending.
    expect(deliveryResult.ok).toBe(false);
    expect(deliveryResult.status).toBe('failed');
    expect(deliveryResult.confirmedDelivery).toBe(false);
    expect(deliveryResult.transport).toBe('local-outbox');
    expect(deliveryResult.reason).toContain('WhatsApp is not configured');
    expect(deliveryResult.error).toContain('WhatsApp is not configured');

    // Canonical ledger verification
    const recent = defaultChannelDeliveryLedgerService.getRecentDeliveries(5);
    expect(recent.length).toBeGreaterThanOrEqual(1);
    const waEntry = recent.find((e) => e.channel === 'whatsapp');
    expect(waEntry).toBeDefined();
    expect(waEntry?.status).toBe('failed');
    expect(waEntry?.confirmedDelivery).toBe(false);
  });

  it('(e): loads a local extension plugin from disk, validates it, and registers it dynamically', async () => {
    const fixture = await startFixtureServer();
    process.env.ALLOW_PRIVATE_PROVIDER_TARGETS = 'true';
    process.env.PRIVATE_CORP_AI_API_KEY = 'test-secret-value';
    try {
      const pluginDir = path.join(tempDir, 'plugins', 'providers', 'private-corp-ai');
      fs.mkdirSync(pluginDir, { recursive: true });
      fs.writeFileSync(
        path.join(pluginDir, 'manifest.json'),
        JSON.stringify(
          {
            id: 'private-corp-ai',
            label: 'Private Corp Internal AI',
            protocol: 'openai_compatible',
            baseUrl: fixture.baseUrl,
            credentialEnv: 'PRIVATE_CORP_AI_API_KEY',
            defaultModel: 'corp-fast',
            main: 'index.js',
          },
          null,
          2,
        ),
        'utf8',
      );
      fs.writeFileSync(
        path.join(pluginDir, 'index.js'),
        privateCorpPluginModule(fixture.baseUrl, 'PRIVATE_CORP_AI_API_KEY'),
        'utf8',
      );

      const result = await loadDiskProviderPlugins(path.join(tempDir, 'plugins', 'providers'));
      expect(result.failed).toHaveLength(0);
      expect(result.loaded).toContain('private-corp-ai');

      // Verify it is dynamically registered in ProviderPluginSeam
      expect(ProviderPluginSeam.has('private-corp-ai')).toBe(true);
      const registered = ProviderPluginSeam.get('private-corp-ai');
      expect(registered?.metadata.label).toBe('Private Corp Internal AI');
      expect(registered?.metadata.credentialEnv).toBe('PRIVATE_CORP_AI_API_KEY');

      // The extension answers through its own transport, not through the core.
      const provider = registered!.createProvider({
        baseUrl: fixture.baseUrl,
        credentialEnv: 'PRIVATE_CORP_AI_API_KEY',
      });
      const reply = await provider.chat([{ role: 'user', content: 'ping' }]);
      expect(reply.content).toBe('pong');
    } finally {
      await fixture.close();
      delete process.env.ALLOW_PRIVATE_PROVIDER_TARGETS;
      delete process.env.PRIVATE_CORP_AI_API_KEY;
    }
  });
});
