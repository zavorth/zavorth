/**
 * LLM runtime canonical execution.
 *
 * The canonical model-runtime path: routes late, reuses the preserved
 * provider-chain execution loop, applies the normalized tool-call mapping and
 * the structured-output boundary, records context pressure and returns the
 * normalized response with the single canonical route receipt. Also owns the
 * canonical streaming projection over the same loop.
 */

import { randomUUID } from 'crypto';
import {
  NORMALIZED_MODEL_REQUEST_CONTRACT_VERSION,
  RuntimeModelFailureError,
  type NormalizedModelRequest,
  type ResolvedModelRoute,
  type LlmRuntimeResult as CanonicalModelRuntimeResult,
  type LlmRuntimeStreamEvent as CanonicalModelStreamEvent,
} from '../../../../../contracts/runtime/model/index.js';
import type { ContextPressureSnapshot } from '../../../../../domain/observability/diagnostics/ContextPressureTelemetryService.js';
import { isAbortError } from '../LlmRuntimeAbortUtils.js';
import type {
  ChatMessage,
  LlmRuntimeExecutionContext,
  LlmRuntimeResult,
  LlmRuntimeStreamEvent,
  ToolDefinition,
} from './LlmRuntimeContracts.js';
import { isNormalizedModelRequest, toLegacyRunOptions } from './LlmRuntimeContracts.js';
import { executeLlmRuntimeDetailed } from './LlmRuntimeExecutionLoop.js';
import { mergeLlmRuntimeMetadata } from './LlmRuntimeAttemptTelemetry.js';

/**
 * Canonical execution path: routes late, reuses the preserved
 * provider-chain loop, and returns a normalized response with the single
 * canonical route receipt. Errors surface as classified failures.
 */
export async function executeLlmRuntimeCanonical(
  ctx: LlmRuntimeExecutionContext,
  messages: ChatMessage[],
  positionalTools: ToolDefinition[] | undefined,
  request: NormalizedModelRequest,
): Promise<CanonicalModelRuntimeResult> {
  const requestedRoute = ctx.routeResolver.resolve();
  let execution: LlmRuntimeResult;
  try {
    execution = await executeLlmRuntimeDetailed(ctx, messages, request.tools ?? positionalTools, toLegacyRunOptions(request));
  } catch (error) {
    throw toLlmCanonicalExecutionError(ctx, error, requestedRoute);
  }
  const route = resolveLlmExecutedRoute(ctx, execution, requestedRoute);
  const declaredTools = request.tools ?? positionalTools;
  const { response } = ctx.toolCallMapper.map({
    response: execution.response,
    route,
    ...(declaredTools ? { declaredTools } : {}),
  });
  const finalResponse = applyLlmStructuredOutputBoundary(ctx, response, route, request);
  const receipt = ctx.receiptMapper.toCanonicalReceipt(execution.route, route);
  const metadata = mergeLlmRuntimeMetadata(execution.metadata, {
    routeReceipt: receipt,
    capabilityEvidence: ctx.routeResolver.capabilityEvidence(route),
    contextPressure: recordLlmContextPressure(ctx, request, route, finalResponse),
  });
  recordSessionTokenUsage(ctx, request, route, finalResponse);
  return {
    providerName: execution.providerName,
    modelName: execution.modelName,
    response: finalResponse,
    route,
    ...(metadata ? { metadata } : {}),
  };
}

/** Canonical streaming: the same loop, projected through contract stream events. */
export async function *streamLlmRuntimeChat(
  ctx: LlmRuntimeExecutionContext,
  messages: ChatMessage[],
  tools?: ToolDefinition[],
  options?: NormalizedModelRequest,
): AsyncIterable<CanonicalModelStreamEvent> {
  const request: NormalizedModelRequest = isNormalizedModelRequest(options)
    ? options
    : {
        messages,
        ...(tools ? { tools } : {}),
        stream: true,
        metadata: { requestId: randomUUID(), surface: 'runtime' },
        contractVersion: NORMALIZED_MODEL_REQUEST_CONTRACT_VERSION,
      };
  const requestedRoute = ctx.routeResolver.resolve();
  const queued: CanonicalModelStreamEvent[] = [];
  let wake: (() => void) | null = null;
  const settled: { done: boolean; result: LlmRuntimeResult | null; error: unknown } = {
    done: false,
    result: null,
    error: null,
  };
  const resume = (): void => {
    const pending = wake;
    wake = null;
    pending?.();
  };
  void executeLlmRuntimeDetailed(ctx, messages, request.tools ?? tools, {
    ...toLegacyRunOptions(request),
    stream: {
      mode: 'auto',
      onEvent: (event) => {
        // The canonical terminal event is synthesized from the final result.
        if (event.type !== 'done') {
          queued.push(toLlmCanonicalStreamEvent(event));
        }
        return undefined;
      },
    },
  }).then(
    (result) => { settled.result = result; settled.done = true; resume(); },
    (error: unknown) => { settled.error = error; settled.done = true; resume(); },
  );
  for (;;) {
    while (queued.length > 0) {
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      yield queued.shift()!;
    }
    if (settled.done) {
      break;
    }
    await new Promise<void>((resolve) => {
      wake = resolve;
      if (settled.done || queued.length > 0) {
        wake = null;
        resolve();
      }
    });
  }
  if (settled.error !== null) {
    throw toLlmCanonicalExecutionError(ctx, settled.error, requestedRoute);
  }
  const result = settled.result;
  if (!result) {
    throw new Error('Canonical stream finished without a model result.');
  }
  const route = resolveLlmExecutedRoute(ctx, result, requestedRoute);
  const declaredTools = request.tools ?? tools;
  const { response } = ctx.toolCallMapper.map({
    response: result.response,
    route,
    ...(declaredTools ? { declaredTools } : {}),
  });
  const streamResponse = applyLlmStructuredOutputBoundary(ctx, response, route, request);
  const receipt = ctx.receiptMapper.toCanonicalReceipt(result.route, route);
  recordSessionTokenUsage(ctx, request, route, streamResponse);
  yield {
    type: 'done',
    done: true,
    response: streamResponse,
    metadata: {
      routeReceiptId: route.routeReceiptId,
      routeReceipt: receipt,
      providerName: result.providerName,
      modelName: result.modelName,
      contextPressure: recordLlmContextPressure(ctx, request, route, streamResponse),
    },
  };
}

function toLlmCanonicalStreamEvent(event: LlmRuntimeStreamEvent): CanonicalModelStreamEvent {
  return {
    type: event.type,
    ...(typeof event.delta === 'string' ? { delta: event.delta } : {}),
    ...(typeof event.accumulated === 'string' ? { accumulated: event.accumulated } : {}),
    ...(typeof event.chunkIndex === 'number' ? { chunkIndex: event.chunkIndex } : {}),
    metadata: {
      ...((typeof event.metadata === 'object' && event.metadata !== null)
        ? event.metadata as Record<string, unknown>
        : {}),
      ...(event.toolCallDelta ? { toolCallDelta: event.toolCallDelta } : {}),
      providerName: event.providerName,
      modelName: event.modelName,
      fallback: event.fallback,
      native: event.native,
    },
  };
}

/** The route for the provider/model that actually served the call. */
function resolveLlmExecutedRoute(
  ctx: LlmRuntimeExecutionContext,
  execution: LlmRuntimeResult,
  requestedRoute: ResolvedModelRoute,
): ResolvedModelRoute {
  const executedModelId = String(execution.modelName || '').trim();
  if (
    execution.providerName === requestedRoute.providerId
    && (!executedModelId || executedModelId === requestedRoute.modelId)
  ) {
    return requestedRoute;
  }
  try {
    return ctx.routeResolver.resolve({
      providerName: execution.providerName,
      ...(executedModelId ? { modelName: executedModelId } : {}),
    });
  } catch {
    // Providers without canonical route metadata (bespoke SDK transports)
    // keep the requested route; the receipt still records what executed.
    return requestedRoute;
  }
}

function toLlmCanonicalExecutionError(
  ctx: LlmRuntimeExecutionContext,
  error: unknown,
  route: ResolvedModelRoute,
): unknown {
  if (error instanceof RuntimeModelFailureError) {
    return error;
  }
  if (isAbortError(error)) {
    // Caller cancellation is not a provider failure: preserve the AbortError shape.
    return error;
  }
  return ctx.failurePolicy.toError(ctx.failurePolicy.classify(error, {
    providerId: route.providerId,
    modelId: route.modelId,
    protocol: route.protocol,
    route,
  }));
}

/**
 * Structured output boundary (certification limitation #4): validate/repair
 * canonical response content against the declared response format. No
 * response format means no boundary work.
 */
function applyLlmStructuredOutputBoundary(
  ctx: LlmRuntimeExecutionContext,
  response: CanonicalModelRuntimeResult['response'],
  route: ResolvedModelRoute,
  request: NormalizedModelRequest,
): CanonicalModelRuntimeResult['response'] {
  if (!request.responseFormat) {
    return response;
  }
  const validation = ctx.structuredOutputBoundary.validate({
    content: response.content,
    responseFormat: request.responseFormat,
    providerId: route.providerId,
    modelId: route.modelId,
  });
  return {
    ...response,
    metadata: {
      ...response.metadata,
      repaired: response.metadata.repaired || validation.repaired,
      diagnostics: {
        ...(response.metadata.diagnostics ?? {}),
        structuredOutput: {
          schemaName: request.responseFormat.name ?? null,
          repaired: validation.repaired,
        },
      },
    },
  };
}

/**
 * Feeds the session token meter from the same turn data the context-pressure
 * seam sees. Sessions without an id are unattributable and skipped; the meter
 * itself owns validation and audit-failure resilience.
 */
function recordSessionTokenUsage(
  ctx: LlmRuntimeExecutionContext,
  request: NormalizedModelRequest,
  route: ResolvedModelRoute,
  response: CanonicalModelRuntimeResult['response'],
): void {
  const sessionId = String(request.metadata.sessionId || '').trim();
  if (!sessionId) return;
  const tokens = response.tokens;
  if (
    !tokens
    || (
      tokens.input <= 0
      && tokens.output <= 0
      && (tokens.cacheRead ?? 0) <= 0
      && (tokens.cacheWrite ?? 0) <= 0
      && (tokens.reasoning ?? 0) <= 0
    )
  ) {
    return;
  }
  ctx.tokenMeter.record({
    sessionId,
    requestId: request.metadata.requestId,
    inputTokens: tokens.input || 0,
    outputTokens: tokens.output || 0,
    ...(tokens.reasoning ? { reasoningTokens: tokens.reasoning } : {}),
    ...(tokens.cacheRead ? { cacheReadTokens: tokens.cacheRead } : {}),
    ...(tokens.cacheWrite ? { cacheWriteTokens: tokens.cacheWrite } : {}),
    providerName: route.providerId,
    modelId: route.modelId,
    surface: request.metadata.surface || null,
  });
}

/**
 * Records the turn's token footprint against the route's context window so
 * every surface sharing this runtime sees the same pressure signal.
 * Returns null when no session or token usage is available (nothing to say).
 */
function recordLlmContextPressure(
  ctx: LlmRuntimeExecutionContext,
  request: NormalizedModelRequest,
  route: ResolvedModelRoute,
  response: CanonicalModelRuntimeResult['response'],
): ContextPressureSnapshot | null {
  const sessionId = String(request.metadata.sessionId || '').trim();
  const inputTokens = response.tokens?.input || 0;
  const outputTokens = response.tokens?.output || 0;
  if (!sessionId || (inputTokens <= 0 && outputTokens <= 0)) {
    return null;
  }
  return ctx.contextPressure.recordTurn(sessionId, inputTokens, outputTokens, {
    modelId: route.modelId,
    ...(route.contextWindow ? { maxTokens: route.contextWindow } : {}),
  });
}
