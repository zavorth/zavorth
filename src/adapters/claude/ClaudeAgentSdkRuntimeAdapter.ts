/**
 * Claude Agent SDK Runtime Adapter - Stub
 * 
 * This is a minimal stub for the Claude Agent SDK adapter.
 * The actual implementation would integrate with the Claude SDK.
 */

export interface ClaudeAgentSdkRuntimeConfig {
  apiKey?: string;
  model?: string;
}

export interface ClaudeAgentSdkRuntime {
  sendMessage: (message: string) => Promise<string>;
  close: () => Promise<void>;
}

export async function createClaudeAgentSdkRuntimeFromEnv(
  _config?: ClaudeAgentSdkRuntimeConfig
): Promise<ClaudeAgentSdkRuntime> {
  // Stub implementation - returns a mock runtime
  return {
    sendMessage: async (_message: string) => {
      return '[Claude SDK Stub] Message sent';
    },
    close: async () => {
      // No-op
    },
  };
}