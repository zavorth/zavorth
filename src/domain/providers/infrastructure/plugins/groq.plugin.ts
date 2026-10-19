import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const groqPlugin = createDeclarativeProviderPlugin({
  id: 'groq',
  label: 'Groq',
  protocol: 'openai_compatible',
  baseUrl: 'https://api.groq.com/openai/v1',
  credentialEnv: 'GROQ_API_KEY',
  defaultModel: 'llama-3.3-70b-versatile',
});

export default groqPlugin;
