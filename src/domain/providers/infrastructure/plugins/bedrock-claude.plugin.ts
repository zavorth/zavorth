import { BedrockClaudeProviderAdapter } from '../../../../adapters/providers/BedrockClaudeProviderAdapter.js';
import type { ProviderPlugin } from '../plugin/ProviderPluginSeam.js';
import { isProviderConfigured } from '../../catalog/UniversalProviderCatalog.js';

const bedrockClaudePlugin: ProviderPlugin = {
  metadata: {
    id: 'bedrock-claude',
    label: 'AWS Bedrock Claude',
    aliases: ['amazon-bedrock', 'amazon_bedrock', 'aws-bedrock', 'bedrock', 'bedrock_claude'],
    protocol: 'claude_native',
    baseUrl: null,
    // AWS SDK auth: the curated catalog entry keys off the region variable, not a secret.
    credentialEnv: 'AWS_REGION',
    defaultModel: 'anthropic.claude-3-5-sonnet-latest-20250929-v1:0',
  },
  isAvailable: () => isProviderConfigured('bedrock-claude'),
  createProvider: (ctx) => new BedrockClaudeProviderAdapter({
    modelName: ctx.modelName ?? undefined,
  }),
};

export default bedrockClaudePlugin;
