import { AnthropicVertexProviderAdapter } from '../../../../adapters/providers/AnthropicVertexProviderAdapter.js';
import type { ProviderPlugin } from '../plugin/ProviderPluginSeam.js';
import { isProviderConfigured } from '../../catalog/UniversalProviderCatalog.js';

const anthropicVertexPlugin: ProviderPlugin = {
  metadata: {
    id: 'anthropic-vertex',
    label: 'Anthropic via Google Cloud Vertex',
    aliases: ['anthropic_vertex', 'claude-vertex', 'vertex-claude'],
    protocol: 'claude_native',
    baseUrl: null,
    credentialEnv: 'ANTHROPIC_VERTEX_PROJECT_ID',
    defaultModel: 'claude-sonnet-4-6',
  },
  isAvailable: () => isProviderConfigured('anthropic-vertex'),
  createProvider: (ctx) => new AnthropicVertexProviderAdapter({
    modelName: ctx.modelName ?? undefined,
  }),
};

export default anthropicVertexPlugin;
