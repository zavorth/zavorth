import { ProviderFactory } from '../../../../../src/domain/providers/infrastructure/adapters/ProviderFactory.js';
import { LlmRuntimeService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { RuntimeRouteResolver } from '../../../../../src/domain/providers/infrastructure/llm/RuntimeRouteResolver.js';
import { ProviderPluginSeam } from '../../../../../src/domain/providers/infrastructure/plugin/ProviderPluginSeam.js';
import {
  makeOutTreePlugin,
  OUT_OF_TREE_PLUGIN_ID,
} from './OutTreeProviderPlugin.fixture.js';
import type { ILlmProvider, LlmResponse } from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

function fakeClient(
  handler: (messages: unknown, tools?: unknown, options?: unknown) => Promise<LlmResponse>,
): ILlmProvider {
  return { name: 'plugin-client', chat: handler as ILlmProvider['chat'] };
}

function plainClient(reply: string): ILlmProvider {
  return fakeClient(async () => ({ content: reply, toolCalls: [], finishReason: 'stop' }));
}

describe('Provider plugin seam', () => {
  const envBackup = { ...process.env };

  afterEach(() => {
    ProviderPluginSeam.resetForTests();
    jest.restoreAllMocks();
    process.env = { ...envBackup };
  });

  it('registers an in-tree plugin and routes through the canonical runtime end to end', async () => {
    ProviderPluginSeam.register({
      metadata: {
        id: 'acme-local',
        label: 'Acme Local',
        protocol: 'openai_compatible',
        baseUrl: 'http://127.0.0.1:9099/v1',
        credentialEnv: null,
        defaultModel: 'acme/small',
      },
      createProvider: () => plainClient('plugin answer'),
    });

    const engine = new LlmRuntimeService('acme-local');
    const route = engine.resolveRoute();
    expect(route.providerId).toBe('acme-local');
    expect(route.modelId).toBe('acme/small');
    expect(route.baseUrl).toBe('http://127.0.0.1:9099/v1');
    expect(engine.isProviderAvailable('acme-local')).toBe(true);

    const result = await engine.chatDetailed([{ role: 'user', content: 'oi' }], undefined, {
      providerName: 'acme-local',
    });
    expect(result.response.content).toBe('plugin answer');
    expect(ProviderFactory.resolveRuntimeTarget('acme-local').baseUrl).toBe('http://127.0.0.1:9099/v1');
  });

  it('accepts an out-of-tree plugin without any core change', async () => {
    ProviderPluginSeam.register(makeOutTreePlugin());
    const engine = new LlmRuntimeService(OUT_OF_TREE_PLUGIN_ID);

    const result = await engine.chatDetailed([{ role: 'user', content: 'hello' }], undefined, {
      providerName: OUT_OF_TREE_PLUGIN_ID,
    });

    expect(result.response.content).toBe('out-of-tree plugin reply');
    expect(result.route.providerName).toBe(OUT_OF_TREE_PLUGIN_ID);
    expect(engine.resolveRoute({ providerName: OUT_OF_TREE_PLUGIN_ID }).protocol).toBe('custom');
  });

  it('carries a custom protocol verbatim into the canonical route', () => {
    ProviderPluginSeam.register({
      metadata: {
        id: 'acme-bespoke',
        label: 'Acme Bespoke',
        protocol: 'custom',
        baseUrl: 'https://acme.test/api',
        credentialEnv: null,
        defaultModel: 'acme/bespoke-1',
      },
      createProvider: () => plainClient(''),
    });
    const route = new RuntimeRouteResolver().resolve({ providerName: 'acme-bespoke' });
    expect(route.protocol).toBe('custom');
    expect(route.baseUrl).toBe('https://acme.test/api');
  });

  it('local plugin without a credential resolves an empty credentialRef', () => {
    ProviderPluginSeam.register({
      metadata: {
        id: 'acme-nolimit',
        label: 'Acme No Key',
        protocol: 'ollama_native',
        baseUrl: 'http://127.0.0.1:11434/v1',
        credentialEnv: null,
        defaultModel: 'acme/mini',
      },
      createProvider: () => plainClient(''),
    });
    const route = new RuntimeRouteResolver().resolve({ providerName: 'acme-nolimit' });
    expect(route.credentialRef).toBe('');
  });

  it('remote plugin exposes only the credential env NAME, never the value', () => {
    process.env.ACME_REMOTE_KEY = 'sk-remote-super-secret';
    ProviderPluginSeam.register({
      metadata: {
        id: 'acme-remote',
        label: 'Acme Remote',
        protocol: 'openai_compatible',
        baseUrl: 'https://remote.acme.test/v1',
        credentialEnv: 'ACME_REMOTE_KEY',
        defaultModel: 'acme/big',
      },
      createProvider: () => plainClient(''),
    });
    const route = new RuntimeRouteResolver().resolve({ providerName: 'acme-remote' });
    expect(route.credentialRef).toBe('env:ACME_REMOTE_KEY');
    expect(JSON.stringify(route)).not.toContain('sk-remote-super-secret');
  });

  it('honors tool-calling rejections: emulated tool calling, tools declared usable', () => {
    ProviderPluginSeam.register({
      metadata: {
        id: 'acme-notext',
        label: 'Acme No Native Tools',
        protocol: 'openai_compatible',
        baseUrl: 'https://acme.test/v1',
        credentialEnv: null,
        defaultModel: 'acme/plain',
        toolCalling: 'emulated',
        capabilities: { tools: true },
      },
      createProvider: () => plainClient(''),
    });
    const route = new RuntimeRouteResolver().resolve({ providerName: 'acme-notext' });
    expect(route.toolCalling).toBe('emulated');
    expect(route.capabilities.tools).toBe(true);
  });

  it('honors streaming-only declarations', () => {
    ProviderPluginSeam.register({
      metadata: {
        id: 'acme-stream-only',
        label: 'Acme Stream Only',
        protocol: 'custom',
        baseUrl: 'https://acme.test/v1',
        credentialEnv: null,
        defaultModel: 'acme/stream',
        streamingMode: 'native',
      },
      createProvider: () => plainClient(''),
    });
    const route = new RuntimeRouteResolver().resolve({ providerName: 'acme-stream-only' });
    expect(route.streaming).toBe('native');
    expect(route.capabilities.streaming).toBe(true);
    expect(route.capabilities.tools).toBe(false);
  });

  it('honors a plugin that rejects capabilities outright', () => {
    ProviderPluginSeam.register({
      metadata: {
        id: 'acme-plain',
        label: 'Acme Plain',
        protocol: 'openai_compatible',
        baseUrl: 'https://acme.test/v1',
        credentialEnv: null,
        defaultModel: 'acme/plain',
        capabilities: {
          tools: false,
          vision: false,
          reasoning: false,
          streaming: false,
          structuredOutput: false,
        },
      },
      createProvider: () => plainClient(''),
    });
    const route = new RuntimeRouteResolver().resolve({ providerName: 'acme-plain' });
    expect(route.capabilities.tools).toBe(false);
    expect(route.capabilities.streaming).toBe(false);
    expect(route.capabilities.vision).toBe(false);
    expect(route.toolCalling).toBe('unknown');
  });

  it('unregister removes the seam registration and its catalog entry', () => {
    ProviderPluginSeam.register({
      metadata: {
        id: 'acme-temporary',
        label: 'Acme Temporary',
        protocol: 'custom',
        baseUrl: 'https://tmp.acme.test/v1',
        credentialEnv: null,
        defaultModel: 'acme/tmp',
      },
      createProvider: () => plainClient(''),
    });
    expect(ProviderPluginSeam.has('acme-temporary')).toBe(true);
    expect(ProviderPluginSeam.unregister('acme-temporary')).toBe(true);
    expect(ProviderPluginSeam.has('acme-temporary')).toBe(false);
    expect(() => ProviderFactory.normalizeProviderName('acme-temporary')).toThrow();
  });

  it('rejects malformed plugin registrations at the seam boundary', () => {
    expect(() => ProviderPluginSeam.register({
      metadata: {
        id: '  ',
        label: 'x',
        protocol: 'custom',
        baseUrl: null,
        credentialEnv: null,
        defaultModel: 'm',
      },
      createProvider: () => plainClient(''),
    })).toThrow(/non-empty/);
  });

  it('plugin clients remain wrapped by the engine guarantees (egress guard)', async () => {
    let serializedAtClient = '';
    ProviderPluginSeam.register({
      metadata: {
        id: 'acme-secure',
        label: 'Acme Secure',
        protocol: 'custom',
        baseUrl: 'https://secure.acme.test/v1',
        credentialEnv: null,
        defaultModel: 'acme/secure',
      },
      createProvider: () => fakeClient(async (messages) => {
        serializedAtClient = JSON.stringify(messages);
        return { content: 'ok', toolCalls: [], finishReason: 'stop' };
      }),
    });
    const engine = new LlmRuntimeService('acme-secure');

    await engine.chatDetailed(
      [{ role: 'user', content: 'Debug this token: OPENAI_API_KEY=sk-live12345678901234567890' }],
      undefined,
      { providerName: 'acme-secure' },
    );
    expect(serializedAtClient).not.toContain('sk-live12345678901234567890');
  });
});
