import { LocalLlamaProvider } from '../adapters/LocalLlamaProvider.js';
import type { ProviderPlugin } from '../plugin/ProviderPluginSeam.js';
import { isProviderConfigured } from '../../catalog/UniversalProviderCatalog.js';

const lmstudioPlugin: ProviderPlugin = {
  metadata: {
    id: 'lmstudio',
    label: 'LM Studio (local)',
    aliases: ['lm-studio', 'lm_studio'],
    protocol: 'openai_compatible',
    baseUrl: 'http://localhost:1234/v1',
    credentialEnv: null,
    defaultModel: 'local-model',
  },
  isAvailable: () => isProviderConfigured('lmstudio'),
  createProvider: (ctx) => new LocalLlamaProvider({
    baseUrl: ctx.baseUrl || 'http://localhost:1234/v1',
    modelName: ctx.modelName || 'local-model',
  }),
};

export default lmstudioPlugin;
