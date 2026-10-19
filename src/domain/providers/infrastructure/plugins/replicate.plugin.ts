import type { ProviderPlugin } from '../plugin/ProviderPluginSeam.js';

const replicatePlugin: ProviderPlugin = {
  metadata: {
    id: 'replicate',
    label: 'Replicate',
    protocol: 'openai_compatible',
    baseUrl: 'https://api.replicate.com/v1',
    credentialEnv: 'REPLICATE_API_TOKEN',
    defaultModel: 'meta/llama-3.1-405b-instruct',
  },
  createProvider: () => {
    throw new Error(
      'Replicate provider not yet implemented. Use zavorth_replicate tool directly.'
    );
  },
};

export default replicatePlugin;
