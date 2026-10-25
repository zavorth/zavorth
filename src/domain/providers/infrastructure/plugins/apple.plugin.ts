import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const applePlugin = createDeclarativeProviderPlugin({
  id: 'apple',
  label: 'Apple Intelligence',
  aliases: ['apple-intelligence', 'apple_intelligence'],
  protocol: 'openai_compatible',
  baseUrl: 'https://apple-intelligence.googleapis.com/v1',
  credentialEnv: 'APPLE_INTELLIGENCE_CLIENT_ID',
  defaultModel: 'apple-intelligence-chat',
});

export default applePlugin;
