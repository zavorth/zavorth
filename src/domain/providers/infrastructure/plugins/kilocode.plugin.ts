import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const kilocodePlugin = createDeclarativeProviderPlugin({
  id: 'kilocode',
  label: 'Kilocode',
  aliases: ['kilocode-ai', 'kilocode_ai'],
  protocol: 'openai_compatible',
  baseUrl: 'https://api.kilocode.ai/v1',
  credentialEnv: 'KILOCODE_API_KEY',
  defaultModel: '',
});

export default kilocodePlugin;
