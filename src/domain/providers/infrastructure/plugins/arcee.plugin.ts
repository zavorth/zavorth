import { GatewayProvider } from '../adapters/GatewayProvider.js';
import type { ProviderPlugin } from './ProviderPlugin.js';

const arceePlugin: ProviderPlugin = {
  manifest: {
    name: 'arcee',
    aliases: ['arcee-ai', 'arcee_ai'],
    description: 'Arcee AI',
    authType: 'api_key',
    envVars: ['ARCEE_API_KEY'],
    baseUrl: 'https://api.arcee.ai/v2',
  },
  create: (target) => new GatewayProvider({
    name: 'arcee',
    baseURL: target.baseUrl || 'https://api.arcee.ai/v2',
    apiKey: target.apiKey || 'arcee-api-key',
    modelName: target.modelName,
  }),
};

export default arceePlugin;
