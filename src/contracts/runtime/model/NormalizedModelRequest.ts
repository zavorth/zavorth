/**
 * Canonical normalized model request contract.
 *
 * `NormalizedModelRequest` is the only request shape the canonical runtime and
 * the agent loop produce. Provider adapters translate it into their wire
 * payloads; no surface or loop may know any provider-specific payload shape.
 */
import { CONTRACTS } from '../../registry.js';
import type { ChatMessage, ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';

export const NORMALIZED_MODEL_REQUEST_CONTRACT_VERSION = CONTRACTS.NORMALIZED_MODEL_REQUEST;

/** Structured output instruction, provider-agnostic. */
export type ResponseFormat = {
  /** JSON schema the response is expected to satisfy. */
  jsonSchema: Record<string, unknown>;
  /** Optional logical name for the response format. */
  name?: string;
};

export type RequestMetadata = {
  /** Request correlation id. */
  requestId: string;
  /** Emitting surface (cli, dashboard, acp, telegram, ...). */
  surface: string;
  /** Optional run/session linkage. */
  runId?: string;
  sessionId?: string;
  /** Optional actor on whose behalf the request runs. */
  actorId?: string;
};

export type NormalizedModelRequest = {
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  responseFormat?: ResponseFormat;
  /** Whether the caller wants a streamed execution. */
  stream: boolean;
  signal?: AbortSignal;
  maxTokens?: number;
  temperature?: number;
  metadata: RequestMetadata;
  contractVersion: typeof NORMALIZED_MODEL_REQUEST_CONTRACT_VERSION;
};
