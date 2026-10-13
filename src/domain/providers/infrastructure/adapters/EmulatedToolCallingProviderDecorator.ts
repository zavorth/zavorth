import type {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition,
} from '../../domain/ports/ILanguageModelProvider.js';
import {
  UniversalCapabilityBroker,
  type UniversalCapabilityBrokerOptions,
  ZAVORTH_TOOL_SPEC_IMMUNE_MARKER,
  ZAVORTH_STRUCTURED_OUTPUT_MARKER,
} from '../../../../domain/providers/application/services/UniversalCapabilityBroker.js';

export {
  ZAVORTH_TOOL_SPEC_IMMUNE_MARKER,
  ZAVORTH_STRUCTURED_OUTPUT_MARKER,
  UniversalCapabilityBrokerOptions,
};

/**
 * EmulatedToolCallingProviderDecorator is a backward-compatible wrapper of
 * UniversalCapabilityBroker. It preserves the existing decorator contract
 * while unifying tool calling, structured JSON output, and context budgeting.
 */
export class EmulatedToolCallingProviderDecorator extends UniversalCapabilityBroker {
  constructor(
    inner: ILlmProvider,
    runtime: UniversalCapabilityBrokerOptions = {},
  ) {
    super(inner, runtime);
  }
}
