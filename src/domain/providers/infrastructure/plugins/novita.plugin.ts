import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const novitaPlugin = createDeclarativeProviderPlugin({
  id: 'novita',
  label: 'Novita AI',
  aliases: ['novita-ai', 'novita_ai'],
  protocol: 'openai_compatible',
  baseUrl: 'https://api.novita.ai/v3/openai',
  credentialEnv: 'NOVITA_API_KEY',
  defaultModel: '',
});

export default novitaPlugin;
