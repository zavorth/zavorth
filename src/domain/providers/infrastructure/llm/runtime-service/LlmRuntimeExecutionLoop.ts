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
} from '../../../../../security/LlmEgressGuard.js';
import { createMiddlewareBudget } from '../../../../../contracts/middleware/ZavorthMiddlewareChainContract.js';
import { runPluginOsHook } from '../../../../../services/PluginOsHookPipelineAccess.js';
import { uniqueProvidersFromHops } from '../UserStackProviderChain.js';
import { ProviderHotPathCircuitBreaker } from '../ProviderHotPathCircuitBreaker.js';
import { createClaudeAgentSdkRuntimeFromEnv } from '../../../../../adapters/claude/ClaudeAgentSdkRuntimeAdapter.js';
import {
  abortableDelay,
  isAbortError,
  throwIfAborted,
  toAbortError,
} from '../LlmRuntimeAbortUtils.js';
import {
  optimizePromptCacheForProvider as optimizePromptCacheForProviderBridge,
} from '../LlmPromptCacheOptimizerBridge.js';
import type {
  ChatMessage,
  LlmRuntimeExecutionContext,
  LlmRuntimeProviderAttempt,
  LlmRuntimeResult,
  LlmRunOptions,
  ToolDefinition,
} from './LlmRuntimeContracts.js';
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
        const response = await ctx.chatProvider({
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
        void circuit.recordSuccess(providerName);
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
