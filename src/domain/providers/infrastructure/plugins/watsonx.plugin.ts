import type { ProviderPlugin } from '../plugin/ProviderPluginSeam.js';

const watsonxPlugin: ProviderPlugin = {
  metadata: {
    id: 'watsonx',
    label: 'IBM watsonx',
    protocol: 'openai_compatible',
    baseUrl: 'https://us-south.ml.cloud.ibm.com/ml/v1',
    credentialEnv: 'WATSONX_API_KEY',
    defaultModel: 'meta-llama/llama-3-70b-instruct',
  },
  createProvider: () => {
    throw new Error(
      'IBM watsonx provider not yet implemented.'
    );
  },
};

export default watsonxPlugin;
