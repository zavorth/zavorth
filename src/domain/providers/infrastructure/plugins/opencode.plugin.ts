import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const opencodePlugin = createDeclarativeProviderPlugin({
  id: 'opencode',
  label: 'OpenCode',
  protocol: 'openai_compatible',
  baseUrl: 'https://opencode.ai/zen/v1',
  credentialEnv: 'OPENCODE_API_KEY',
  defaultModel: '',
});

export default opencodePlugin;
