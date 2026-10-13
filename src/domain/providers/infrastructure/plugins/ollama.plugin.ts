import { LocalLlamaProvider } from '../adapters/LocalLlamaProvider.js';
import type { ProviderPlugin } from './ProviderPlugin.js';
import { getModelForProvider } from '../../../../config/index.js';

const ollamaPlugin: ProviderPlugin = {
  manifest: {
    name: 'ollama',
    aliases: ['local-llama', 'local_llama', 'localllama'],
    description: 'Ollama (local models)',
    authType: 'none',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: process.env.OLLAMA_MODEL || getModelForProvider('ollama'),
  },
  create: (target) => new LocalLlamaProvider({
    baseUrl: target.baseUrl || process.env.OLLAMA_BASE_URL || 'http://localhost:11434/v1',
    modelName: target.modelName || process.env.OLLAMA_MODEL || getModelForProvider('ollama'),
  }),
};

export default ollamaPlugin;
