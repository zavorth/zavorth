import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const xaiPlugin = createDeclarativeProviderPlugin({
  id: 'xai',
  label: 'xAI (Grok)',
  protocol: 'openai_compatible',
  baseUrl: 'https://api.x.ai/v1',
  credentialEnv: 'XAI_API_KEY',
  defaultModel: 'grok-4',
});

export default xaiPlugin;
