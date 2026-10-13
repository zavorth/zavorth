/**
 * @deprecated Legacy root path kept for strangler compatibility until M13.
 */
export type { TransportAdapter, GeminiInteractionsTransportOptions, KeyRotationHooks, StreamingKeyOperation } from '../../domain/providers/infrastructure/transports/index.js';
export { OpenAITransport, AnthropicTransport, BedrockTransport, CodexTransport, GeminiTransport, GeminiInteractionsTransport, RotatingKeyClient } from '../../domain/providers/infrastructure/transports/index.js';
