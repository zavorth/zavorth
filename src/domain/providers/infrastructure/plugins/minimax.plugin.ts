import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const minimaxPlugin = createDeclarativeProviderPlugin({
  id: 'minimax',
  label: 'MiniMax',
  protocol: 'openai_compatible',
  baseUrl: 'https://api.minimax.chat/v1',
  credentialEnv: 'MINIMAX_API_KEY',
  defaultModel: '',
});

export default minimaxPlugin;
