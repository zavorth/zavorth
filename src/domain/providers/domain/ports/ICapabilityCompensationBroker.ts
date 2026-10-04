import type {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition,
} from './ILanguageModelProvider.js';

export const ZAVORTH_TOOL_SPEC_IMMUNE_MARKER = '<!-- zavorth:immune-tool-spec -->';
export const ZAVORTH_STRUCTURED_OUTPUT_MARKER = '<!-- zavorth:structured-output-spec -->';

export type CapabilityCompensationKind =
  | 'tool_calling'
  | 'structured_output'
  | 'context_budget'
  | 'vision_polyfill'
  | (string & Record<never, never>);

export interface CapabilityCompensationReceipt {
  readonly kind: CapabilityCompensationKind;
  readonly applied: boolean;
  readonly reason: string;
  readonly metadata?: Record<string, unknown>;
}

export interface CapabilityCompensationSummary {
  readonly compensated: boolean;
  readonly receipts: readonly CapabilityCompensationReceipt[];
}

export interface CapabilityCompensationOptions {
  forceStructuredOutput?: boolean;
  responseSchema?: Record<string, unknown>;
  maxContextTokens?: number;
  enableVisionPolyfill?: boolean;
  repairRetry?: boolean;
  dialectLearning?: boolean;
}

export interface CapabilityCompensationContext {
  messages: ChatMessage[];
  options?: ProviderChatOptions & CapabilityCompensationOptions;
  tools?: ToolDefinition[];
  modelId?: string | null;
}

export interface ICapabilityInterceptor {
  readonly kind: CapabilityCompensationKind;
  readonly priority?: number;
  interceptRequest?(
    context: CapabilityCompensationContext,
  ): Promise<CapabilityCompensationReceipt | null> | CapabilityCompensationReceipt | null;
  interceptResponse?(
    response: LlmResponse,
    context: CapabilityCompensationContext,
  ): Promise<{ response: LlmResponse; receipt?: CapabilityCompensationReceipt }> | { response: LlmResponse; receipt?: CapabilityCompensationReceipt };
}

/**
 * Universal Capability Compensation Broker interface.
 * Transparently wraps any language model provider and compensates for missing
 * native capabilities (tool calling, structured JSON output, context limits, vision).
 * Pluggable interceptors allow runtime extension for any future capability dimension.
 */
export interface ICapabilityCompensationBroker extends ILlmProvider {
  getLastCompensationSummary?(): CapabilityCompensationSummary | null;
  registerInterceptor?(interceptor: ICapabilityInterceptor): void;
  getInterceptors?(): readonly ICapabilityInterceptor[];
}
