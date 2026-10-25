import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const togetherPlugin = createDeclarativeProviderPlugin({
  id: 'together',
  label: 'Together AI',
  protocol: 'openai_compatible',
  baseUrl: 'https://api.together.xyz/v1',
  credentialEnv: 'TOGETHER_API_KEY',
  defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
});

export default togetherPlugin;
