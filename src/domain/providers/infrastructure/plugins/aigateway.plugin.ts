import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const aigatewayPlugin = createDeclarativeProviderPlugin({
  id: 'aigateway',
  label: 'AI Gateway (OpenAI-compatible proxy)',
  aliases: ['ai-gateway', 'ai_gateway'],
  protocol: 'openai_compatible',
  baseUrl: null,
  credentialEnv: 'AIGATEWAY_API_KEY',
  defaultModel: '',
});

export default aigatewayPlugin;
