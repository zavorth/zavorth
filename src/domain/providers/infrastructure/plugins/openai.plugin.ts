import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const openaiPlugin = createDeclarativeProviderPlugin({
  id: 'openai',
  label: 'OpenAI',
  protocol: 'openai_compatible',
  baseUrl: 'https://api.openai.com/v1',
  credentialEnv: 'OPENAI_API_KEY',
  defaultModel: 'gpt-4o',
});

export default openaiPlugin;
