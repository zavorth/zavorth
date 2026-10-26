/**
 * Out-of-tree plugin fixture: simulates a third-party plugin package that
 * imports only the public seam surface and the provider interface, proving a
 * provider plugs in without touching the core or any surface.
 */

import { ProviderPluginSeam, type ProviderPlugin } from '../../../../../src/domain/providers/infrastructure/plugin/ProviderPluginSeam.js';
import type { ILlmProvider, LlmResponse } from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

export const OUT_OF_TREE_PLUGIN_ID = 'acme-outtree';

function outOfTreeClient(): ILlmProvider {
  return {
    name: OUT_OF_TREE_PLUGIN_ID,
    async chat(): Promise<LlmResponse> {
      return {
        content: 'out-of-tree plugin reply',
        toolCalls: [],
        finishReason: 'stop',
      };
    },
  };
}

export function makeOutTreePlugin(): ProviderPlugin {
  return {
    metadata: {
      id: OUT_OF_TREE_PLUGIN_ID,
      label: 'Acme Out Of Tree',
      protocol: 'custom',
      baseUrl: 'https://outtree.acme.test/v1',
      credentialEnv: null,
      defaultModel: 'acme/outtree-1',
      capabilities: { chat: true, tools: false, streaming: false, vision: false, reasoning: false, promptCaching: false, structuredOutput: false },
    },
    createProvider: () => outOfTreeClient(),
  };
}

/** How a real external plugin would self-register at bootstrap. */
export function registerOutOfTreePlugin(): void {
  ProviderPluginSeam.register(makeOutTreePlugin());
}
