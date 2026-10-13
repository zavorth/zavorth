/**
 * Claude Agent SDK as a bespoke provider plugin.
 *
 * The SDK reaches models through a process-spawned client, not an HTTP
 * endpoint, so it plugs into the canonical runtime through the provider
 * plugin seam with protocol `bespoke` and a URL-less route. The wrapper
 * exposes the SDK adapter as a plain `ILlmProvider`; availability stays
 * self-declared by the adapter (credentials + explicit enable flag).
 */

import {
  createClaudeAgentSdkRuntimeFromEnv,
  CLAUDE_AGENT_SDK_DEFAULT_MODEL,
} from '../../../../adapters/claude/ClaudeAgentSdkRuntimeAdapter.js';
import type {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  ProviderChatOptions,
  ToolDefinition,
} from '../../domain/ports/ILanguageModelProvider.js';
import { ProviderPluginSeam, type ProviderPlugin } from './ProviderPluginSeam.js';

export const CLAUDE_AGENT_SDK_PLUGIN_ID = 'claude-agent-sdk';

class ClaudeAgentSdkProvider implements ILlmProvider {
  public readonly name = CLAUDE_AGENT_SDK_PLUGIN_ID;

  public async chat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): Promise<LlmResponse> {
    const adapter = createClaudeAgentSdkRuntimeFromEnv();
    const result = await adapter.chatDetailed(messages, tools, {
      providerName: CLAUDE_AGENT_SDK_PLUGIN_ID,
      ...(options?.modelName ? { modelName: options.modelName } : {}),
      allowFallback: false,
      ...(options?.signal ? { signal: options.signal } : {}),
    });
    return result.response;
  }
}

export const claudeAgentSdkProviderPlugin: ProviderPlugin = {
  metadata: {
    id: CLAUDE_AGENT_SDK_PLUGIN_ID,
    label: 'Claude Agent SDK',
    protocol: 'bespoke',
    baseUrl: null,
    credentialEnv: null,
    defaultModel: CLAUDE_AGENT_SDK_DEFAULT_MODEL,
    capabilities: { chat: true, tools: true, streaming: true },
    toolCalling: 'native',
    streamingMode: 'native',
  },
  createProvider: () => new ClaudeAgentSdkProvider(),
  isAvailable: () => createClaudeAgentSdkRuntimeFromEnv().isAvailable(),
};

/** Idempotent registration used by the runtime composition root. */
export function registerClaudeAgentSdkPlugin(): void {
  if (ProviderPluginSeam.has(CLAUDE_AGENT_SDK_PLUGIN_ID)) {
    return;
  }
  ProviderPluginSeam.register(claudeAgentSdkProviderPlugin);
}
