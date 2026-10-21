import { LocalLlamaProvider } from '../adapters/LocalLlamaProvider.js';
import type { ProviderPlugin } from './ProviderPlugin.js';
import { findModelForProvider } from '../../../../config/index.js';

const ollamaDefaultModel = process.env.OLLAMA_MODEL || findModelForProvider('ollama') || 'llama3';

const ollamaPlugin: ProviderPlugin = {
  manifest: {
    name: 'ollama',
    aliases: ['local-llama', 'local_llama', 'localllama'],
    description: 'Ollama (local models)',
    authType: 'none',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: ollamaDefaultModel,
  },
  create: (target) => new LocalLlamaProvider({
    baseUrl: target.baseUrl || process.env.OLLAMA_BASE_URL || 'http://localhost:11434/v1',
    modelName: target.modelName || ollamaDefaultModel,
  }),
};

export default ollamaPlugin;
