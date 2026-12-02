import { LocalLlamaProvider } from '../adapters/LocalLlamaProvider.js';
import type { ProviderPlugin } from '../plugin/ProviderPluginSeam.js';
import { isProviderConfigured } from '../../catalog/UniversalProviderCatalog.js';
import { findModelForProvider } from '../../../../shared/config/index.js';

// A plugin manifest is declarative: it must load in a workspace with no model
// configured. The selection path keeps failing loud because `getModelForProvider`
// is used there, never here.
const ollamaDefaultModel = process.env.OLLAMA_MODEL || findModelForProvider('ollama') || 'llama3';

const ollamaPlugin: ProviderPlugin = {
  metadata: {
    id: 'ollama',
    label: 'Ollama (local models)',
    aliases: ['local-llama', 'local_llama', 'localllama'],
    protocol: 'ollama_native',
    baseUrl: 'http://localhost:11434/v1',
    credentialEnv: null,
    defaultModel: ollamaDefaultModel,
  },
  isAvailable: () => isProviderConfigured('ollama'),
  createProvider: (ctx) => new LocalLlamaProvider({
    baseUrl: ctx.baseUrl || process.env.OLLAMA_BASE_URL || 'http://localhost:11434/v1',
    modelName: ctx.modelName || ollamaDefaultModel,
  }),
};

export default ollamaPlugin;
