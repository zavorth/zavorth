/**
 * LLM runtime execution loop.
 *
 * The provider-chain execution path: egress sanitization, governed
 * middleware, user-stack hop planning, llm.before_request plugin hooks, the
 * circuit-breaker-guarded provider/model attempt loop (claude-agent-sdk seam,
 * provider adapters, prompt-cache optimization), failure-policy retry
 * decisions, route receipts and llm.after_request hooks. Provider seams
 * (availability, adapter construction, provider chat) are called through the
 * late-bound host so instance overrides stay in effect.
 */

import {
  buildLlmEgressGuardMetadata,
  sanitizeLlmEgressPayload,
} from '../../../../../domain/security/LlmEgressGuard.js';
import { createMiddlewareBudget } from '../../../../../contracts/middleware/ZavorthMiddlewareChainContract.js';
import { runPluginOsHook } from '../../../../ecosystem/application/PluginOsHookPipelineAccess.js';
import { uniqueProvidersFromHops } from '../UserStackProviderChain.js';
import { ProviderHotPathCircuitBreaker } from '../ProviderHotPathCircuitBreaker.js';
import { getFabricResilienceRuntime } from '../../fabric/FabricResilienceRuntime.js';
import { createClaudeAgentSdkRuntimeFromEnv } from '../../adapters/ClaudeAgentSdkRuntimeAdapter.js';
import {
  abortableDelay,
  isAbortError,
  throwIfAborted,
  toAbortError,
} from '../LlmRuntimeAbortUtils.js';
import {
  optimizePromptCacheForProvider as optimizePromptCacheForProviderBridge,
} from '../LlmPromptCacheOptimizerBridge.js';
import { repairToolCalls } from '../ToolCallExtractionMapper.js';
import type {
  ChatMessage,
  LlmRuntimeExecutionContext,
  LlmRuntimeProviderAttempt,
  LlmRuntimeResult,
  LlmRunOptions,
  ToolDefinition,
} from './LlmRuntimeContracts.js';
import type { FabricResilienceRuntime } from '../../fabric/FabricResilienceRuntime.js';
import {
  getLlmPreferredProviderName,
  isLlmClaudeAgentSdkProvider,
  normalizeLlmProviderName,
  resolveLlmModelAttemptsForProvider,
  resolveLlmProviderChatOptions,
  resolveLlmSecondaryModelId,
  resolveLlmUserStackHops,
} from './LlmRuntimeProviderSupport.js';
import {
  buildLlmProviderNativeCapabilityMetadata,
  buildLlmRuntimeRouteReceipt,
  mergeLlmRuntimeMetadata,
  recordLlmRuntimeAttempt,
  redactLlmErrorMessage,
} from './LlmRuntimeAttemptTelemetry.js';

/**
 * Documented Fabric adapter id for the canonical LLM hot path when the
 * route resolver yields no usable protocol: the loop has no adapter id of
 * its own, so unknown routes degrade to the shared `'llm'` identity.
 */
const FABRIC_LLM_DEFAULT_ADAPTER_ID = 'llm';

/**
 * Fabric adapter id for a provider hop. The canonical route has no adapter
 * id field, so the resolved wire protocol — the resolver's answer for the
 * adapter kind — stands in for it; routes that cannot be described fall
 * back to the documented `'llm'` default. Purely an identity for the fabric
 * breaker key: the loop never dispatches through the Fabric.
 */
function fabricAdapterIdFor(ctx: LlmRuntimeExecutionContext, providerName: string): string {
  try {
    const protocol = ctx.routeResolver.protocolFor(providerName);
    return protocol && protocol !== 'custom' ? protocol : FABRIC_LLM_DEFAULT_ADAPTER_ID;
  } catch {
    return FABRIC_LLM_DEFAULT_ADAPTER_ID;
  }
}

/**
 * Advisory failover proposal for a classified failure. Telemetry only: the
 * result is discarded on purpose (the resolver records its own events) and
 * `ctx.failurePolicy` stays the sole retry/fallback authority. `aborted`
 * failures are the caller's cancellation, not a provider defect, so they
 * never propose.
 */
function proposeFabricFailover(
  fabric: FabricResilienceRuntime,
  input: {
    providerName: string;
    fabricAdapterId: string;
    failureClass: string;
    retryAfterMs?: number;
  },
): void {
  fabric.resolver.propose({
    modality: 'chat',
    reason: input.failureClass,
    excludeKey: fabric.breaker.key(input.providerName, input.fabricAdapterId),
    ...(input.retryAfterMs !== undefined ? { retryAfterMs: input.retryAfterMs } : {}),
  });
}

export async function executeLlmRuntimeDetailed(
  ctx: LlmRuntimeExecutionContext,
  messages: ChatMessage[],
  tools?: ToolDefinition[],
  options?: LlmRunOptions,
): Promise<LlmRuntimeResult> {
  throwIfAborted(options?.signal);
  const guardedPayload = sanitizeLlmEgressPayload(messages, tools);
  const safeMessages = guardedPayload.messages;
  const safeTools = guardedPayload.tools;
  const egressGuardMetadata = buildLlmEgressGuardMetadata(guardedPayload.report);
  if (ctx.middlewareChain) {
    const chainResult = await ctx.middlewareChain.execute(
      {
        stage: 'context_assembly',
        payload: { messages: safeMessages.length, tools: safeTools?.length ?? 0 },
      },
      {
        sessionId: options?.telemetry?.sessionId ?? '',
        userId: '',
        tier: 'core',
        budget: createMiddlewareBudget(30_000),
      },
    );
    if (chainResult.kind === 'deny' || chainResult.kind === 'timeout' || chainResult.kind === 'error') {
      throw new Error(`Middleware ${chainResult.kind}: ${chainResult.reason}`);
    }
  }
  // Default fallback is on unless the caller or the composition pins it off.
  const fallbackAllowed = options?.allowFallback !== false && ctx.defaultAllowFallback;
  const stackHops = resolveLlmUserStackHops(options, fallbackAllowed, ctx.preferredProviderName);
  let providerChain = uniqueProvidersFromHops(stackHops);
  const primaryProviderName = providerChain[0] || getLlmPreferredProviderName(ctx.preferredProviderName);
  let requestedProviderName = normalizeLlmProviderName(
    options?.providerName || getLlmPreferredProviderName(ctx.preferredProviderName),
  );

  const beforeLlmHook = await runPluginOsHook({
    event: 'llm.before_request',
    workspace: options?.workspace ?? null,
    context: {
      messageCount: safeMessages.length,
      toolCount: Array.isArray(safeTools) ? safeTools.length : 0,
      requestedProviderName,
      primaryProviderName,
      providerChain: [...providerChain],
    },
  });
  if (!beforeLlmHook.ok) {
    const vetoMsg = beforeLlmHook.vetoReason || 'LLM request blocked by llm.before_request hook.';
    throw new Error(`LLM call was vetoed by plugin hook: ${vetoMsg}`);
  }
  if (typeof beforeLlmHook.context?.requestedProviderName === 'string' && beforeLlmHook.context.requestedProviderName.trim()) {
    requestedProviderName = normalizeLlmProviderName(beforeLlmHook.context.requestedProviderName);
  }
  if (Array.isArray(beforeLlmHook.context?.providerChain) && beforeLlmHook.context.providerChain.length > 0) {
    providerChain = beforeLlmHook.context.providerChain.map(String);
  }
  const secondaryModelId = resolveLlmSecondaryModelId(options);
  const circuit = ProviderHotPathCircuitBreaker.getInstance();
  // Fabric resilience trio. Default resolved here (hot-path singleton
  // pattern) so tests and composition can reset/rewire it; everything the
  // loop does with it is advisory/telemetry only.
  const fabric = ctx.fabricResilience ?? getFabricResilienceRuntime();
  const attempts: LlmRuntimeProviderAttempt[] = [];
  let lastError: unknown = null;

  for (const providerName of providerChain) {
    throwIfAborted(options?.signal);
    const providerOptions = resolveLlmProviderChatOptions(providerName, primaryProviderName, options);
    const attemptStartedAt = Date.now();

    if (!circuit.canAttempt(providerName)) {
      recordLlmRuntimeAttempt(attempts, {
        providerName,
        modelName: providerOptions?.modelName || null,
        status: 'skipped_unavailable',
        fallback: providerName !== primaryProviderName,
        durationMs: Date.now() - attemptStartedAt,
        error: 'circuit_breaker_open',
      }, {
        options,
        requestedProviderName,
        primaryProviderName,
        fallbackAllowed,
      });
      continue;
    }

    if (!ctx.isProviderAvailable(providerName)) {
      recordLlmRuntimeAttempt(attempts, {
        providerName,
        modelName: providerOptions?.modelName || null,
        status: 'skipped_unavailable',
        fallback: providerName !== primaryProviderName,
        durationMs: Date.now() - attemptStartedAt,
      }, {
        options,
        requestedProviderName,
        primaryProviderName,
        fallbackAllowed,
      });
      continue;
    }

    // Fabric gate: per provider::adapter circuit over the Fabric breaker.
    // Checked after availability so an unavailable provider cannot burn the
    // HALF_OPEN probe token without a real attempt. `acquire` (not
    // `canAttempt`) is the execution-path check — a HALF_OPEN probe consumes
    // its trial token exactly once here, and CLOSED passes without consuming
    // anything, so there is no double counting.
    const fabricAdapterId = fabricAdapterIdFor(ctx, providerName);
    if (!fabric.breaker.acquire(providerName, fabricAdapterId)) {
      // Same skip semantics as the hot-path branch above.
      recordLlmRuntimeAttempt(attempts, {
        providerName,
        modelName: providerOptions?.modelName || null,
        status: 'skipped_unavailable',
        fallback: providerName !== primaryProviderName,
        durationMs: Date.now() - attemptStartedAt,
        error: 'circuit_breaker_open',
      }, {
        options,
        requestedProviderName,
        primaryProviderName,
        fallbackAllowed,
      });
      continue;
    }

    const modelAttempts = resolveLlmModelAttemptsForProvider(
      stackHops,
      providerName,
      primaryProviderName,
      options?.modelName || null,
      providerOptions?.modelName || null,
      secondaryModelId,
    );

    for (let modelIndex = 0; modelIndex < modelAttempts.length; modelIndex += 1) {
      const modelName = modelAttempts[modelIndex];
      const modelAttemptStartedAt = Date.now();
      const usingSecondary = Boolean(
        secondaryModelId && modelName && modelName === secondaryModelId,
      );
      try {
        // Prompt-cache optimization happens on the prompt build path BEFORE
        // the adapter call (H7): strategy choice is data-driven from the
        // resolved route's structured capabilities.
        const promptCachePlan = optimizePromptCacheForProviderBridge(
          ctx.promptCacheOptimizer,
          ctx.routeResolver,
          safeMessages,
          safeTools,
          providerName,
          modelName,
          redactLlmErrorMessage,
        );
        if (isLlmClaudeAgentSdkProvider(providerName)) {
          const adapter = createClaudeAgentSdkRuntimeFromEnv();
          const result = await adapter.chatDetailed(promptCachePlan.messages, promptCachePlan.tools, {
            providerName,
            ...(modelName ? { modelName } : {}),
            allowFallback: false,
            ...(options?.signal ? { signal: options.signal } : {}),
            ...(options?.toolPolicy ? { toolPolicy: options.toolPolicy } : {}),
            ...(options?.stream ? { stream: options.stream } : {}),
          });
          void circuit.recordSuccess(providerName);
          fabric.breaker.recordSuccess(providerName, fabricAdapterId);
          recordLlmRuntimeAttempt(attempts, {
            providerName,
            modelName,
            status: 'succeeded',
            fallback: providerName !== primaryProviderName || usingSecondary,
            durationMs: Date.now() - modelAttemptStartedAt,
          }, {
            options,
            requestedProviderName,
            primaryProviderName,
            fallbackAllowed,
          });
          const claudeResult = {
            ...result,
            metadata: mergeLlmRuntimeMetadata(
              result.metadata,
              egressGuardMetadata,
              promptCachePlan.metadata,
              buildLlmProviderNativeCapabilityMetadata({
                providerName,
                modelName,
                metadata: result.metadata,
                content: result.response.content,
              }),
              usingSecondary ? { usedSecondaryModel: true, secondaryModelId } : undefined,
              {
                userStackFallback: true,
                fallbackAllowed,
                circuitBreakers: circuit.snapshot(),
                fabricCircuits: fabric.breaker.snapshots(),
              },
            ),
            route: buildLlmRuntimeRouteReceipt({
              messages: promptCachePlan.messages,
              tools: promptCachePlan.tools,
              requestedProviderName,
              primaryProviderName,
              providerName,
              modelName,
              fallbackAllowed,
              providerChain,
              attempts,
            }),
          };
          await runPluginOsHook({
            event: 'llm.after_request',
            workspace: options?.workspace ?? null,
            context: {
              ok: true,
              providerName,
              modelName,
              durationMs: Date.now() - modelAttemptStartedAt,
            },
          });
          return claudeResult;
        }

        const provider = ctx.createProvider(providerName);
        const rawResponse = await ctx.chatProvider({
          provider,
          providerName,
          modelName,
          primaryProviderName,
          messages: promptCachePlan.messages,
          tools: promptCachePlan.tools,
          providerOptions: {
            ...(providerOptions || {}),
            ...(modelName ? { modelName } : {}),
          },
          options,
        });
        let response = rawResponse;
        if (
          (!rawResponse.toolCalls || rawResponse.toolCalls.length === 0) &&
          typeof rawResponse.content === 'string' &&
          rawResponse.content.trim().length > 0 &&
          Array.isArray(promptCachePlan.tools) &&
          promptCachePlan.tools.length > 0
        ) {
          const allowedToolNames = new Set(
            promptCachePlan.tools
              .map((t) => {
                const candidate = t as { readonly name?: string; readonly function?: { readonly name?: string } };
                return candidate.name ?? candidate.function?.name ?? '';
              })
              .filter((name) => name.length > 0),
          );
          const repaired = repairToolCalls(rawResponse.content);
          const validatedCalls = repaired.toolCalls
            .filter((call) => allowedToolNames.has(call.function.name))
            .map((call) => {
              let parsedArgs: Record<string, unknown> = {};
              try {
                const candidate = JSON.parse(call.function.arguments || '{}') as unknown;
                if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
                  parsedArgs = candidate as Record<string, unknown>;
                }
              } catch {
                parsedArgs = {};
              }
              return {
                id: call.id,
                name: call.function.name,
                arguments: parsedArgs,
              };
            });
          if (validatedCalls.length > 0) {
            response = {
              ...rawResponse,
              content: repaired.cleanedContent,
              toolCalls: validatedCalls,
            };
          }
        }
        void circuit.recordSuccess(providerName);
        fabric.breaker.recordSuccess(providerName, fabricAdapterId);
        recordLlmRuntimeAttempt(attempts, {
          providerName,
          modelName,
          status: 'succeeded',
          fallback: providerName !== primaryProviderName || usingSecondary,
          durationMs: Date.now() - modelAttemptStartedAt,
        }, {
          options,
          requestedProviderName,
          primaryProviderName,
          fallbackAllowed,
        });
        const providerResult = {
          providerName,
          modelName,
          response,
          metadata: mergeLlmRuntimeMetadata(
            (response as unknown as { metadata?: Record<string, unknown> }).metadata,
            egressGuardMetadata,
            promptCachePlan.metadata,
            buildLlmProviderNativeCapabilityMetadata({
              providerName,
              modelName,
              metadata: (response as unknown as { metadata?: Record<string, unknown> }).metadata,
              content: response.content,
            }),
            usingSecondary ? { usedSecondaryModel: true, secondaryModelId } : undefined,
            {
              userStackFallback: true,
              fallbackAllowed,
              circuitBreakers: circuit.snapshot(),
              fabricCircuits: fabric.breaker.snapshots(),
            },
          ),
          route: buildLlmRuntimeRouteReceipt({
            messages: promptCachePlan.messages,
            tools: promptCachePlan.tools,
            requestedProviderName,
            primaryProviderName,
            providerName,
            modelName,
            fallbackAllowed,
            providerChain,
            attempts,
          }),
        };
        await runPluginOsHook({
          event: 'llm.after_request',
          workspace: options?.workspace ?? null,
          context: {
            ok: true,
            providerName,
            modelName,
            durationMs: Date.now() - modelAttemptStartedAt,
          },
        });
        return providerResult;
      } catch (error: unknown) {
        lastError = error;
        if (isAbortError(error, options?.signal)) {
          recordLlmRuntimeAttempt(attempts, {
            providerName,
            modelName,
            status: 'failed',
            fallback: providerName !== primaryProviderName || usingSecondary,
            durationMs: Date.now() - modelAttemptStartedAt,
            error: 'llm_request_aborted',
          }, {
            options,
            requestedProviderName,
            primaryProviderName,
            fallbackAllowed,
          });
          throw toAbortError(error);
        }
        void circuit.recordFailure(providerName, error);
        fabric.breaker.recordFailure(providerName, fabricAdapterId, error);
        recordLlmRuntimeAttempt(attempts, {
          providerName,
          modelName,
          status: 'failed',
          fallback: providerName !== primaryProviderName || usingSecondary,
          durationMs: Date.now() - modelAttemptStartedAt,
          error: redactLlmErrorMessage(error),
        }, {
          options,
          requestedProviderName,
          primaryProviderName,
          fallbackAllowed,
        });
        const hasMoreModels = modelIndex < modelAttempts.length - 1;
        const failure = ctx.failurePolicy.classify(error, {
          providerId: providerName,
          modelId: modelName,
          protocol: ctx.routeResolver.protocolFor(providerName),
        });
        const decision = ctx.failurePolicy.decideAttemptRetry(failure, fallbackAllowed);
        if (failure.failureClass !== 'aborted') {
          // Advisory Fabric failover proposal — telemetry only. The result
          // is discarded; `decideAttemptRetry` above already decided what the
          // hot path does next, and nothing else may override it.
          proposeFabricFailover(fabric, {
            providerName,
            fabricAdapterId,
            failureClass: failure.failureClass,
            ...(failure.retryAfterMs !== undefined ? { retryAfterMs: failure.retryAfterMs } : {}),
          });
        }
        // Secondary model only for model-scoped / transient failure classes.
        if (hasMoreModels && decision.retryNextModel) {
          await abortableDelay(
            ctx.failurePolicy.retryDelayMs(failure, modelIndex + 1),
            options?.signal,
          );
          continue;
        }
        if (!fallbackAllowed || decision.surface) {
          // Fail closed: pinned hops and credential/aborted failures never hop providers.
          throw error;
        }
        if (hasMoreModels) {
          // Non-retryable model error on this provider: advance to the next provider.
          break;
        }
        // Continue to next provider in user stack
      }
    }
  }

  if (lastError instanceof Error) {
    await runPluginOsHook({
      event: 'llm.after_request',
      workspace: options?.workspace ?? null,
      context: {
        ok: false,
        error: lastError.message,
        attempts: attempts.length,
      },
    });
    throw lastError;
  }

  await runPluginOsHook({
    event: 'llm.after_request',
    workspace: options?.workspace ?? null,
    context: {
      ok: false,
      error: 'No LLM provider is available for this execution.',
      attempts: attempts.length,
    },
  });
  throw new Error('No LLM provider is available for this execution.');
}
