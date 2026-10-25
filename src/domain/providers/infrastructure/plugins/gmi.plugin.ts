import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const gmiPlugin = createDeclarativeProviderPlugin({
  id: 'gmi',
  label: 'GMI Cloud',
  aliases: ['gmi-cloud', 'gmi_cloud'],
  protocol: 'openai_compatible',
  baseUrl: 'https://api.gmi.cloud/v1',
  credentialEnv: 'GMI_API_KEY',
  defaultModel: '',
});

export default gmiPlugin;
