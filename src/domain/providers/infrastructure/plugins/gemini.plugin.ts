import { GeminiProvider } from '../adapters/GeminiProvider.js';
import type { ProviderPlugin } from '../plugin/ProviderPluginSeam.js';
import { isProviderConfigured } from '../../catalog/UniversalProviderCatalog.js';

const geminiPlugin: ProviderPlugin = {
  metadata: {
    id: 'gemini',
    label: 'Google Gemini',
    protocol: 'gemini_native',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    credentialEnv: 'GEMINI_API_KEY',
    defaultModel: 'gemini-2.5-flash',
  },
  isAvailable: () => isProviderConfigured('gemini'),
  createProvider: () => new GeminiProvider(),
};

export default geminiPlugin;
