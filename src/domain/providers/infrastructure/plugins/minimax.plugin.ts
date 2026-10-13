import { MiniMaxProvider } from '../adapters/MiniMaxProvider.js';
import type { ProviderPlugin } from './ProviderPlugin.js';

const minimaxPlugin: ProviderPlugin = {
  manifest: {
    name: 'minimax',
    description: 'MiniMax',
    authType: 'api_key',
    envVars: ['MINIMAX_API_KEY'],
  },
  create: () => new MiniMaxProvider(),
};

export default minimaxPlugin;
