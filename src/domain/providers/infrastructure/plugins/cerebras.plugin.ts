import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const cerebrasPlugin = createDeclarativeProviderPlugin({
  id: 'cerebras',
  label: 'Cerebras',
  protocol: 'openai_compatible',
  baseUrl: 'https://api.cerebras.ai/v1',
  credentialEnv: 'CEREBRAS_API_KEY',
  defaultModel: 'llama-3.3-70b',
});

export default cerebrasPlugin;
