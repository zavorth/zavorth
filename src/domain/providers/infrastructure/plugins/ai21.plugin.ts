import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const ai21Plugin = createDeclarativeProviderPlugin({
  id: 'ai21',
  label: 'AI21 Labs',
  protocol: 'openai_compatible',
  baseUrl: 'https://api.ai21.com/studio/v1',
  credentialEnv: 'AI21_API_KEY',
  defaultModel: 'jamba-1.5-large',
});

export default ai21Plugin;
