import { AnthropicDirectProviderAdapter } from '../../../../adapters/providers/AnthropicDirectProviderAdapter.js';
import type { ProviderPlugin } from '../plugin/ProviderPluginSeam.js';
import { isProviderConfigured } from '../../catalog/UniversalProviderCatalog.js';

const anthropicDirectPlugin: ProviderPlugin = {
  metadata: {
    id: 'anthropic-direct',
    label: 'Anthropic (Direct SDK)',
    aliases: ['anthropic', 'claude-direct', 'anthropic_direct', 'anthropic-sdk'],
    protocol: 'claude_native',
    baseUrl: null,
    credentialEnv: 'ANTHROPIC_API_KEY',
    defaultModel: 'claude-sonnet-4-6',
  },
  isAvailable: () => isProviderConfigured('anthropic-direct'),
  createProvider: (ctx) => new AnthropicDirectProviderAdapter({
    apiKey: ctx.credentialEnv ? process.env[ctx.credentialEnv] || '' : '',
    baseUrl: ctx.baseUrl ?? undefined,
    modelName: ctx.modelName ?? undefined,
  }),
};

export default anthropicDirectPlugin;
