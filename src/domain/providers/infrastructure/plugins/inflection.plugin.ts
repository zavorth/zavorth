import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const inflectionPlugin = createDeclarativeProviderPlugin({
  id: 'inflection',
  label: 'Inflection AI',
  protocol: 'openai_compatible',
  baseUrl: 'https://api.inflection.ai/v1',
  credentialEnv: 'INFLECTION_API_KEY',
  defaultModel: 'inflection-3',
});

export default inflectionPlugin;
