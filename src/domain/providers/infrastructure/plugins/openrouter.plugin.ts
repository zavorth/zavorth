import { OpenRouterProvider } from '../adapters/OpenRouterProvider.js';
import type { ProviderPlugin } from './ProviderPlugin.js';

const openrouterPlugin: ProviderPlugin = {
  manifest: {
    name: 'openrouter',
    description: 'OpenRouter',
    authType: 'api_key',
    envVars: ['OPENROUTER_API_KEY'],
    defaultModel: 'openrouter/auto',
  },
  create: () => new OpenRouterProvider(),
};

export default openrouterPlugin;
