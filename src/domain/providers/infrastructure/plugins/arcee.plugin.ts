import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const arceePlugin = createDeclarativeProviderPlugin({
  id: 'arcee',
  label: 'Arcee AI',
  aliases: ['arcee-ai', 'arcee_ai'],
  protocol: 'openai_compatible',
  baseUrl: 'https://api.arcee.ai/v2',
  credentialEnv: 'ARCEE_API_KEY',
  defaultModel: '',
});

export default arceePlugin;
