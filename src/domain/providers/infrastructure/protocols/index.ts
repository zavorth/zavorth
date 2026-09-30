/**
 * Protocol Registry Bootstrap
 *
 * Registers all built-in protocol adapters.
 *
 * Called during application initialization.
 * Plugins can register additional adapters via ProtocolRegistry.register().
 *
 * Stable provider surface (do not break without a migration path):
 * ILlmProvider, ProtocolAdapter, ProtocolRegistry, ProviderPluginSeam,
 * ProviderPluginSdk. Shared wire mechanics live in protocols/utils and are
 * reused by adapters — never duplicated per provider.
 */
import { ProtocolRegistry } from './ProtocolRegistry.js';
import { OpenAICompatibleAdapter } from '../adapters/OpenAICompatibleAdapter.js';
import { AnthropicAdapter } from '../adapters/AnthropicAdapter.js';
import { GeminiAdapter } from '../adapters/GeminiAdapter.js';
import { OllamaAdapter } from '../adapters/OllamaAdapter.js';
import { StdioAdapter } from '../adapters/StdioAdapter.js';
import { registerAuth } from '../../../../providers/auth/Registry.js';
import { OAuthAuth } from '../../../../providers/auth/OAuthAuth.js';
import { AwsSdkAuth } from '../../../../providers/auth/AwsSdkAuth.js';
import { VertexAuth } from '../../../../providers/auth/VertexAuth.js';
import { DeviceCodeAuth } from '../../../../providers/auth/DeviceCodeAuth.js';

// Register built-in adapters
ProtocolRegistry.register(new OpenAICompatibleAdapter());
ProtocolRegistry.register(new AnthropicAdapter());
ProtocolRegistry.register(new GeminiAdapter());
ProtocolRegistry.register(new OllamaAdapter());
ProtocolRegistry.register(new StdioAdapter());

// Register non-default credential providers. The 'api_key' default path is
// handled inline by adapters and intentionally left untouched.
registerAuth('oauth', new OAuthAuth('OAUTH_TOKEN'));
registerAuth('aws_sdk', new AwsSdkAuth());
registerAuth('vertex', new VertexAuth('', ''));
registerAuth('device_code', new DeviceCodeAuth('DEVICE_CODE_TOKEN'));