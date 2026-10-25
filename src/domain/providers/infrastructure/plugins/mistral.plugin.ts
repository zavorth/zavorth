import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const mistralPlugin = createDeclarativeProviderPlugin({
  id: 'mistral',
  label: 'Mistral AI',
  protocol: 'openai_compatible',
  baseUrl: 'https://api.mistral.ai/v1',
  credentialEnv: 'MISTRAL_API_KEY',
  defaultModel: 'mistral-large-latest',
});

export default mistralPlugin;
