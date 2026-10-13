import { CerebrasProvider } from '../adapters/CerebrasProvider.js';
import type { ProviderPlugin } from './ProviderPlugin.js';

const cerebrasPlugin: ProviderPlugin = {
  manifest: {
    name: 'cerebras',
    description: 'Cerebras',
    authType: 'api_key',
    envVars: ['CEREBRAS_API_KEY'],
    baseUrl: 'https://api.cerebras.ai/v1',
    defaultModel: 'llama-3.3-70b',
  },
  create: () => new CerebrasProvider(),
};

export default cerebrasPlugin;
