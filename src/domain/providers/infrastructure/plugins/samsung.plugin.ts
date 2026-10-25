import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const samsungPlugin = createDeclarativeProviderPlugin({
  id: 'samsung',
  label: 'Samsung Gauss',
  aliases: ['samsung-gauss', 'samsung_gauss'],
  protocol: 'openai_compatible',
  baseUrl: 'https://api.samsung.com/gauss/v1',
  credentialEnv: 'SAMSUNG_GAUSS_API_KEY',
  defaultModel: 'samsung-gauss-chat',
});

export default samsungPlugin;
