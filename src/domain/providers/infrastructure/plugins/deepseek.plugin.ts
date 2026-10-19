import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const deepseekPlugin = createDeclarativeProviderPlugin({
  id: 'deepseek',
  label: 'DeepSeek',
  protocol: 'openai_compatible',
  baseUrl: 'https://api.deepseek.com/v1',
  credentialEnv: 'DEEPSEEK_API_KEY',
  defaultModel: 'deepseek-chat',
});

export default deepseekPlugin;
