/**
 * LLM runtime attempt telemetry.
 *
 * Provider-attempt recording (shared telemetry service), route-receipt
 * construction, metadata merging, provider-native capability metadata and
 * the redacted error-message projection used across the runtime modules.
 */

import { redactSensitiveText } from '../../../../../domain/security/SensitiveDataGuard.js';
import { createProviderCapabilityMatrix } from '../../../../../bootstrap/composition/container.js';
import { defaultLlmRuntimeTelemetryService, type LlmRuntimeTelemetryAttemptStatus } from '../LlmRuntimeTelemetryService.js';
import type {
  ChatMessage,
  LlmRuntimeProviderAttempt,
  LlmRuntimeResult,
  LlmRuntimeRouteReceipt,
  LlmRunOptions,
} from './LlmRuntimeContracts.js';
import type { ToolDefinition } from '../../../domain/ports/ILanguageModelProvider.js';

const PROVIDER_NATIVE_CAPABILITY_MATRIX = createProviderCapabilityMatrix();

export function recordLlmRuntimeAttempt(
  attempts: LlmRuntimeProviderAttempt[],
  attempt: {
    providerName: string;
    modelName: string | null;
    status: LlmRuntimeTelemetryAttemptStatus;
    fallback: boolean;
    durationMs: number;
    error?: string;
  },
  context: {
    options?: LlmRunOptions;
    requestedProviderName: string;
    primaryProviderName: string;
    fallbackAllowed: boolean;
  },
): void {
  const normalizedAttempt: LlmRuntimeProviderAttempt = {
    ...attempt,
    durationMs: Math.max(0, Math.round(attempt.durationMs)),
  };
  attempts.push(normalizedAttempt);
  defaultLlmRuntimeTelemetryService.recordAttempt({
    ...normalizedAttempt,
    requestedProviderName: context.requestedProviderName,
    primaryProviderName: context.primaryProviderName,
    fallbackAllowed: context.fallbackAllowed,
    surface: context.options?.telemetry?.surface || 'runtime',
    runId: context.options?.telemetry?.runId || null,
    traceId: context.options?.telemetry?.traceId || null,
    sessionId: context.options?.telemetry?.sessionId || null,
  });
}

export function buildLlmRuntimeRouteReceipt(input: {
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  requestedProviderName: string;
  primaryProviderName: string;
  providerName: string;
  modelName: string | null;
  fallbackAllowed: boolean;
  providerChain: string[];
  attempts: LlmRuntimeProviderAttempt[];
}): LlmRuntimeRouteReceipt {
  return {
    source: 'LlmRuntimeService',
    requestedProviderName: input.requestedProviderName,
    primaryProviderName: input.primaryProviderName,
    providerName: input.providerName,
    modelName: input.modelName,
    fallbackAllowed: input.fallbackAllowed,
    fallbackUsed:
      input.providerName !== input.primaryProviderName
      || input.attempts.some((attempt) => attempt.fallback === true && attempt.status === 'succeeded'),
    providerChain: input.providerChain,
    attempts: input.attempts.map((attempt) => ({ ...attempt })),
    request: {
      messageCount: input.messages.length,
      toolCount: input.tools?.length || 0,
      inputChars: input.messages.reduce((total, message) => total + String(message.content || '').length, 0),
    },
  };
}

export function mergeLlmRuntimeMetadata(
  ...items: Array<Record<string, unknown> | undefined>
): Record<string, unknown> | undefined {
  const present = items.filter((item): item is Record<string, unknown> => Boolean(item));
  if (present.length === 0) {
    return undefined;
  }
  return Object.assign({}, ...present);
}

export function buildLlmProviderNativeCapabilityMetadata(input: {
  providerName: string;
  modelName: string | null;
  metadata?: Record<string, unknown>;
  content?: string | null;
}): Record<string, unknown> | undefined {
  const summary = PROVIDER_NATIVE_CAPABILITY_MATRIX.summarizeMetadata(input);
  const assessments = Array.isArray(summary.assessments) ? summary.assessments : [];
  const hasNativeTokenStreaming = input.metadata?.providerNativeTokenStreaming === true;
  if (assessments.length === 0 && !hasNativeTokenStreaming) {
    return undefined;
  }
  return {
    providerNativeCapabilityMatrix: summary,
  };
}

export function redactLlmErrorMessage(error: unknown): string {
  return redactSensitiveText(error instanceof Error ? error.message : String(error || 'unknown error'));
}

export type { LlmRuntimeResult };
