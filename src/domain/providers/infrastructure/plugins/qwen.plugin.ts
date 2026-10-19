import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const qwenPlugin = createDeclarativeProviderPlugin({
  id: 'qwen',
  label: 'Qwen (Alibaba)',
  aliases: ['puter'],
  protocol: 'openai_compatible',
  baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  credentialEnv: 'QWEN_API_KEY',
  defaultModel: '',
});

export default qwenPlugin;
