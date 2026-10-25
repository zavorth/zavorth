import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const openrouterPlugin = createDeclarativeProviderPlugin({
  id: 'openrouter',
  label: 'OpenRouter',
  protocol: 'openai_compatible',
  baseUrl: 'https://openrouter.ai/api/v1',
  credentialEnv: 'OPENROUTER_API_KEY',
  defaultModel: 'openrouter/auto',
});

export default openrouterPlugin;
