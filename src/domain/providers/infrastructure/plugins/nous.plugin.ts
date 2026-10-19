import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const nousPlugin = createDeclarativeProviderPlugin({
  id: 'nous',
  label: 'Nous Research',
  aliases: ['nous-research', 'nous_research'],
  protocol: 'openai_compatible',
  baseUrl: 'https://api.nousresearch.com/v1',
  credentialEnv: 'NOUS_API_KEY',
  defaultModel: '',
});

export default nousPlugin;
