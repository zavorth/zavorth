import { GoogleGenAiProviderAdapter } from '../../../../adapters/providers/GoogleGenAiProviderAdapter.js';
import type { ProviderPlugin } from '../plugin/ProviderPluginSeam.js';
import { isProviderConfigured } from '../../catalog/UniversalProviderCatalog.js';

const googleGenaiPlugin: ProviderPlugin = {
  metadata: {
    id: 'google-genai',
    label: 'Google GenAI SDK',
    aliases: ['genai', 'google_genai', 'google-ai'],
    protocol: 'gemini_native',
    baseUrl: null,
    credentialEnv: 'GOOGLE_GENAI_API_KEY',
    defaultModel: 'gemini-2.5-flash',
  },
  isAvailable: () => isProviderConfigured('google-genai'),
  createProvider: (ctx) => new GoogleGenAiProviderAdapter({
    apiKey: (ctx.credentialEnv ? process.env[ctx.credentialEnv] : '') || process.env.GEMINI_API_KEY || '',
    modelName: ctx.modelName ?? undefined,
  }),
};

export default googleGenaiPlugin;
