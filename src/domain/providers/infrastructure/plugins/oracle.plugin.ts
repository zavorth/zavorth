import { createDeclarativeProviderPlugin } from '../plugin/DeclarativeProviderPlugin.js';

const oraclePlugin = createDeclarativeProviderPlugin({
  id: 'oracle',
  label: 'Oracle Cloud Infrastructure Generative AI',
  aliases: ['oci-generative-ai', 'oci-generativeai', 'oracle-cloud-ai'],
  protocol: 'openai_compatible',
  baseUrl: 'https://inference.generativeai.us-ashburn-1.oci.oraclecloud.com/20231130/actions/chatCompletions',
  credentialEnv: 'ORACLE_AI_API_KEY',
  defaultModel: 'meta-llama-3.1-405b-instruct',
});

export default oraclePlugin;
