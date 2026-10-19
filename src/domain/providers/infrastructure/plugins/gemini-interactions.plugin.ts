import { GeminiInteractionsProviderAdapter } from '../adapters/GeminiInteractionsProviderAdapter.js';
import type { ProviderPlugin } from '../plugin/ProviderPluginSeam.js';
import { isProviderConfigured } from '../../catalog/UniversalProviderCatalog.js';

const geminiInteractionsPlugin: ProviderPlugin = {
  metadata: {
    id: 'gemini-interactions',
    label: 'Gemini Interactions API (Beta)',
    aliases: ['google-interactions-api', 'interactions-api'],
    protocol: 'gemini_native',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    credentialEnv: 'GEMINI_INTERACTIONS_API_KEY',
    defaultModel: 'gemini-2.5-flash',
  },
  isAvailable: () => isProviderConfigured('gemini-interactions'),
  createProvider: (ctx) => new GeminiInteractionsProviderAdapter({
    apiKey: (ctx.credentialEnv ? process.env[ctx.credentialEnv] : '') || process.env.GEMINI_API_KEY || '',
    baseUrl: ctx.baseUrl ?? undefined,
    modelName: ctx.modelName ?? undefined,
  }),
};

export default geminiInteractionsPlugin;
