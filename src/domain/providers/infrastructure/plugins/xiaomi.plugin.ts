import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const xiaomiPlugin = createDeclarativeProviderPlugin({
  id: 'xiaomi',
  label: 'Xiaomi MiMo',
  aliases: ['xiaomi-mimo', 'xiaomi_mimo', 'mimo'],
  protocol: 'openai_compatible',
  baseUrl: 'https://api.xiaomimimo.com/v1',
  credentialEnv: 'XIAOMI_API_KEY',
  defaultModel: '',
});

export default xiaomiPlugin;
