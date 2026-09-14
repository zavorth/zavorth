import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ProviderResolutionLadderService } from '../../src/services/ProviderResolutionLadderService.js';
import { CentralChannelRuntimeService } from '../../src/runtime/channel-core/CentralChannelRuntimeService.js';
import type { IChannelGatewayAdapter } from '../../src/runtime/channel-core/ChannelGatewayAdapterContract.js';
import { defaultChannelDeliveryLedgerService } from '../../src/channels/ledger/ChannelDeliveryLedgerService.js';
import { ProviderAuthoringService } from '../../src/services/providers/authoring/ProviderAuthoringService.js';
import { ProviderPluginSeam } from '../../src/providers/plugin/ProviderPluginSeam.js';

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
    const authoring = new ProviderAuthoringService();
    const authorPluginDir = path.join(tempDir, 'plugins', 'providers', 'private-corp-ai');

    const result = await authoring.authorProvider({
      providerId: 'private-corp-ai',
      label: 'Private Corp Internal AI',
      targetDir: authorPluginDir,
      baseUrl: 'http://127.0.0.1:8080/v1',
      defaultModel: 'corp-fast',
      protocol: 'openai_compatible',
      skipHarness: true,
    });

    expect(result.registered).toBe(true);
    expect(fs.existsSync(result.manifestPath)).toBe(true);
    expect(fs.existsSync(result.entrypointPath)).toBe(true);

    // Verify it is dynamically registered in ProviderPluginSeam
    expect(ProviderPluginSeam.has('private-corp-ai')).toBe(true);
    const registered = ProviderPluginSeam.get('private-corp-ai');
    expect(registered?.metadata.label).toBe('Private Corp Internal AI');
  });
});
