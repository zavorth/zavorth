import { LocalLlamaProvider } from '../adapters/LocalLlamaProvider.js';
import type { ProviderPlugin } from '../plugin/ProviderPluginSeam.js';
import { isProviderConfigured } from '../../catalog/UniversalProviderCatalog.js';
import { getModelForProvider } from '../../../../shared/config/index.js';

const ollamaPlugin: ProviderPlugin = {
  metadata: {
    id: 'ollama',
    label: 'Ollama (local models)',
    aliases: ['local-llama', 'local_llama', 'localllama'],
    protocol: 'ollama_native',
    baseUrl: 'http://localhost:11434/v1',
    credentialEnv: null,
    defaultModel: process.env.OLLAMA_MODEL || getModelForProvider('ollama'),
  },
  isAvailable: () => isProviderConfigured('ollama'),
  createProvider: (ctx) => new LocalLlamaProvider({
    baseUrl: ctx.baseUrl || process.env.OLLAMA_BASE_URL || 'http://localhost:11434/v1',
    modelName: ctx.modelName || process.env.OLLAMA_MODEL || getModelForProvider('ollama'),
  }),
};

export default ollamaPlugin;
