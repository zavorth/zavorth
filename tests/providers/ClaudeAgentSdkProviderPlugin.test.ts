import {
  claudeAgentSdkProviderPlugin,
  registerClaudeAgentSdkPlugin,
  CLAUDE_AGENT_SDK_PLUGIN_ID,
} from '../../src/domain/providers/infrastructure/plugin/ClaudeAgentSdkProviderPlugin.js';
import { ProviderPluginSeam } from '../../src/domain/providers/infrastructure/plugin/ProviderPluginSeam.js';

const mockChatDetailed = jest.fn();
const mockIsAvailable = jest.fn().mockReturnValue(true);

jest.mock('../../src/domain/providers/infrastructure/adapters/ClaudeAgentSdkRuntimeAdapter.js', () => ({
  createClaudeAgentSdkRuntimeFromEnv: () => ({
    chatDetailed: mockChatDetailed,
    isAvailable: mockIsAvailable,
  }),
  CLAUDE_AGENT_SDK_DEFAULT_MODEL: 'claude-sonnet-4-6',
}));

describe('ClaudeAgentSdkProviderPlugin (bespoke transport)', () => {
  afterEach(() => {
    ProviderPluginSeam.resetForTests();
    jest.clearAllMocks();
  });

  it('declares a URL-less bespoke route', () => {
    expect(claudeAgentSdkProviderPlugin.metadata.protocol).toBe('bespoke');
    expect(claudeAgentSdkProviderPlugin.metadata.baseUrl).toBeNull();
    expect(claudeAgentSdkProviderPlugin.metadata.defaultModel).toBe('claude-sonnet-4-6');
  });

  it('maps provider chat onto the SDK adapter chatDetailed', async () => {
    mockChatDetailed.mockResolvedValue({
      response: { content: 'sdk answer', toolCalls: [], finishReason: 'stop' },
    });
    const provider = claudeAgentSdkProviderPlugin.createProvider({ baseUrl: null, credentialEnv: null });
    const result = await provider.chat([{ role: 'user', content: 'hi' }], [], { modelName: 'claude-x' });
    expect(result.content).toBe('sdk answer');
    expect(mockChatDetailed).toHaveBeenCalledWith(
      [{ role: 'user', content: 'hi' }],
      [],
      expect.objectContaining({ providerName: CLAUDE_AGENT_SDK_PLUGIN_ID, modelName: 'claude-x', allowFallback: false }),
    );
  });

  it('self-declares availability through the adapter', () => {
    mockIsAvailable.mockReturnValue(false);
    expect(claudeAgentSdkProviderPlugin.isAvailable?.()).toBe(false);
  });

  it('registers idempotently into the plugin seam', () => {
    registerClaudeAgentSdkPlugin();
    registerClaudeAgentSdkPlugin();
    expect(ProviderPluginSeam.list().filter((plugin) => plugin.metadata.id === CLAUDE_AGENT_SDK_PLUGIN_ID)).toHaveLength(1);
  });
});
