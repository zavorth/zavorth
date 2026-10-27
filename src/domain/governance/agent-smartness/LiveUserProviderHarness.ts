import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import type { ChatMessage, ToolDefinition } from '../../providers/domain/ports/ILanguageModelProvider.js';
import { ZavorthI18nService } from '../../../i18n/ZavorthI18nService.js';
import { LlmRuntimeService, type LlmRuntimeResult } from '../../providers/infrastructure/llm/LlmRuntimeService.js';
import { resolveUserProviderSelection, type UserProviderSelection } from '../../ecosystem/application/UserSelectionResolver.js';
import {
  liveProviderFamilyFromId as familyFromProviderId,
  resolveLiveCredentials,
  type LiveProviderFamily,
  type ResolvedLiveCredentials,
} from './LiveProviderCredentials.js';
import { getLiveProviderDefaults } from '../../../shared/config/sections/modelsConfig.js';
import { selectModel } from '../../providers/infrastructure/selection/index.js';
import { collectProviderKeyPool } from '../../../shared/config/sections/providerConfig.js';
import { assertProviderRequestTargetAllowed } from '../../../ai-gateway/lib/security/egressGuard.js';
import { computeRetryDelayMs } from '../../providers/infrastructure/protocols/RetryPolicyEngine.js';
import { multiStepTextPasses } from '../../providers/infrastructure/adapters/LiveProviderResponseParsers.js';
import {
  getLiveProviderProbeAdapter,
  LIVE_PROBE_TOKEN,
  LIVE_MULTI_STEP_TOKEN,
  looksLikeRateLimit,
  parseRetryAfterMs,
  redact,
} from '../../providers/infrastructure/adapters/LiveProviderProbeAdapters.js';
import type {
  LiveProbeRequestContext,
  LiveHttpRequest,
  LiveHttpResponse,
  LiveHarnessResult,
} from '../../providers/domain/LiveProviderProbePort.js';

export {
  resolveLiveCredentials,
  type LiveProviderFamily,
  type ResolvedLiveCredentials,
} from './LiveProviderCredentials.js';
export {
  LIVE_PROBE_TOKEN,
  LIVE_MULTI_STEP_TOKEN,
  looksLikeRateLimit,
  looksLikeModelNotFound,
  parseRetryAfterMs,
} from '../../providers/infrastructure/adapters/LiveProviderProbeAdapters.js';
export type {
  LiveHttpRequest,
  LiveHttpResponse,
  LiveHarnessResult,
} from '../../providers/domain/LiveProviderProbePort.js';

export type LiveHttpTransport = (req: LiveHttpRequest) => Promise<LiveHttpResponse>;
type LiveLlmRuntime = Pick<LlmRuntimeService, 'chatDetailed'>;

function defaultTransport(req: LiveHttpRequest): Promise<LiveHttpResponse> {
  return new Promise((resolve) => {
    const lib = req.url.startsWith('https') ? https : http;
    const request = lib.request(
      req.url,
      {
        method: req.method || 'GET',
        headers: req.headers || {},
        timeout: req.timeoutMs || 45000,
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => resolve({ status: res.statusCode || 0, body }));
      },
    );
    request.on('error', (error) => resolve({ status: 0, body: error.message }));
    request.on('timeout', () => {
      request.destroy();
      resolve({ status: 0, body: 'timeout' });
    });
    if (req.body) request.write(req.body);
    request.end();
  });
}


const RATE_LIMIT_BACKOFF_MS = [2_000, 5_000, 12_000] as const;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Key rotation: delegates to the generic provider key pool. */
export function listGeminiApiKeys(env: NodeJS.ProcessEnv): string[] {
  return collectProviderKeyPool('GEMINI', env);
}

/** Same-family model fallbacks after rate-limit exhaustion (never invents other vendors). */
export function listModelFallbacks(
  family: LiveProviderFamily,
  preferredModel: string | null | undefined,
): string[] {
  const preferred = String(preferredModel || getLiveProviderDefaults(family).model).trim();
  const ranked = selectModel({
    task: 'default',
    providerId: family,
    strategy: 'cheapest',
    limit: 5,
  });
  const pool = [preferred, ...ranked.ranked.map((candidate) => candidate.modelId)];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const model of pool) {
    const id = String(model || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Explicit live-validation missions (echo probe + multi-step tool plan).
 *
 * Ownership map (do not duplicate — extend the owner instead):
 * - Smartness missions (this file): exact-token echo + marker tool round, explicit-only.
 * - Provider registration gate: `UniversalProviderContractHarness` (8 generic checks).
 * - Setup-time validation: `ZavorthProviderLiveValidationService` (consent + proof).
 *
 * The per-vendor probe paths below (gemini/openai/anthropic) are frozen legacy:
 * no new families may be added here — unknown providers resolve through the
 * production runtime path (`runRuntimeProbe`/`runRuntimeMultiStep`), which is
 * provider-agnostic by construction. All raw HTTP in this file funnels through
 * `requestWithRateLimitRetry`, which enforces the single shared SSRF egress
 * boundary owned by `ai-gateway/lib/domain/security/egressGuard` (same as the
 * universal harness).
  */
export class LiveUserProviderHarness {
  private readonly i18n: ZavorthI18nService;

  constructor(
    private readonly options: {
      projectRoot?: string;
      env?: NodeJS.ProcessEnv;
      transport?: LiveHttpTransport;
      runtimeFactory?: (providerId: string) => LiveLlmRuntime;
      /** Injectable sleep for hermetic rate-limit retry tests. */
      sleep?: (ms: number) => Promise<void>;
      /** Max 429 retries per HTTP call (default 3). */
      maxRateLimitRetries?: number;
      /** When true (default), try same-family alternate models after rate-limit exhaustion. */
      enableModelFallbackOnRateLimit?: boolean;
      /** Optional override for rate-limit model cascade (tests / custom strategy). */
      modelFallbacks?: (family: LiveProviderFamily, preferredModel: string | null | undefined) => string[];
    } = {},
  ) {
    this.i18n = new ZavorthI18nService();
    this.i18n.setLocale(this.i18n.resolveFromSource({ env: this.options.env || process.env }));
  }

  private modelCascade(family: LiveProviderFamily, preferredModel: string | null | undefined, enabled: boolean): string[] {
    if (enabled) {
      if (this.options.modelFallbacks) {
        return this.options.modelFallbacks(family, preferredModel);
      }
      return listModelFallbacks(family, preferredModel);
    }
    return [this.requestedModel(family, preferredModel)];
  }

  private requestedModel(family: LiveProviderFamily, modelId: string | null | undefined): string {
    return String(modelId || '').trim() || getLiveProviderDefaults(family).model;
  }

  private transport(): LiveHttpTransport {
    return this.options.transport || defaultTransport;
  }

  private async sleep(ms: number): Promise<void> {
    if (ms <= 0) return;
    const sleeper = this.options.sleep || defaultSleep;
    await sleeper(ms);
  }

  private maxRateLimitRetries(): number {
    const n = this.options.maxRateLimitRetries;
    if (typeof n === 'number' && Number.isFinite(n) && n >= 0) return Math.min(Math.floor(n), 6);
    return RATE_LIMIT_BACKOFF_MS.length;
  }

  /**
   * HTTP with rate-limit retries. Honors "retry in Ns" when present; otherwise exponential backoff.
   * Does not invent success — exhausted 429 still returns the last response.
   */
  private async requestWithRateLimitRetry(
    req: LiveHttpRequest,
  ): Promise<LiveHttpResponse & { rateLimitRetries: number }> {
    // Shared egress boundary: reject disallowed targets before any byte leaves
    // the host. Violations throw and surface as honest `fail`, never success.
    await assertProviderRequestTargetAllowed(req.url);
    const max = this.maxRateLimitRetries();
    let last: LiveHttpResponse = { status: 0, body: 'no response' };
    let rateLimitRetries = 0;
    for (let attempt = 0; attempt <= max; attempt += 1) {
      last = await this.transport()(req);
      const limited = last.status === 429 || looksLikeRateLimit(last.body);
      if (!limited) {
        return { ...last, rateLimitRetries };
      }
      if (attempt >= max) {
        return { ...last, rateLimitRetries };
      }
      const hinted = parseRetryAfterMs(last.body, last.status);
      const backoff = computeRetryDelayMs({
        scheduleMs: RATE_LIMIT_BACKOFF_MS,
        attempt,
        ...(hinted > 0 ? { retryAfterMs: hinted } : {}),
      });
      rateLimitRetries += 1;
      await this.sleep(backoff);
    }
    return { ...last, rateLimitRetries };
  }

  public resolveCredentials(): ResolvedLiveCredentials {
    return resolveLiveCredentials({
      projectRoot: this.options.projectRoot,
      env: this.options.env,
    });
  }

  public async runProbe(): Promise<LiveHarnessResult> {
    const selection = this.resolveSelection();
    if (selection.providerId && !familyFromProviderId(selection.providerId) && !this.options.transport) {
      return this.runRuntimeProbe(selection);
    }
    const creds = this.resolveCredentials();
    if (!creds.apiKey) {
      return {
        status: 'blocked',
        notes: creds.reason || 'No live credentials.',
        evidence: {
          providerId: creds.providerId,
          credentialSource: creds.credentialSource,
          configured: creds.selection.configured,
        },
      };
    }
    if (!creds.family) {
      return {
        status: 'blocked',
        notes: creds.reason || 'No supported live provider family selected.',
        evidence: { providerId: creds.providerId, configured: creds.selection.configured },
      };
    }

    try {
      const adapter = getLiveProviderProbeAdapter(creds.family);
      if (!adapter) {
        return {
          status: 'blocked',
          notes: creds.reason || 'No supported live provider family selected.',
          evidence: { providerId: creds.providerId, configured: creds.selection.configured },
        };
      }
      return await adapter.probe(creds, this.buildProbeContext());
    } catch (error: unknown) {
      return {
        status: 'fail',
        notes: error instanceof Error ? error.message : String(error),
        evidence: { providerId: creds.providerId, family: creds.family },
      };
    }
  }

  public async runMultiStepToolPlan(): Promise<LiveHarnessResult> {
    const selection = this.resolveSelection();
    if (selection.providerId && !familyFromProviderId(selection.providerId) && !this.options.transport) {
      return this.runRuntimeMultiStep(selection);
    }
    const creds = this.resolveCredentials();
    if (!creds.apiKey) {
      return {
        status: 'blocked',
        notes: creds.reason || 'No live credentials for multi-step harness.',
        evidence: {
          providerId: creds.providerId,
          credentialSource: creds.credentialSource,
          configured: creds.selection.configured,
        },
      };
    }
    if (!creds.family) {
      return {
        status: 'blocked',
        notes: creds.reason || 'No supported live provider family selected.',
        evidence: { providerId: creds.providerId, configured: creds.selection.configured },
      };
    }

    const root = this.options.projectRoot || process.cwd();
    const marker = `MS-${crypto.randomBytes(6).toString('hex')}`;
    const markerDir = path.join(root, 'data', 'runtime');
    const markerPath = path.join(markerDir, 'live-multi-step-marker.txt');
    fs.mkdirSync(markerDir, { recursive: true });
    fs.writeFileSync(markerPath, marker, 'utf8');

    const toolResult = () => {
      try {
        return fs.readFileSync(markerPath, 'utf8').trim();
      } catch {
        return '';
      }
    };

    try {
      const adapter = getLiveProviderProbeAdapter(creds.family);
      if (!adapter) {
        return {
          status: 'blocked',
          notes: creds.reason || 'No supported live provider family selected.',
          evidence: { providerId: creds.providerId, configured: creds.selection.configured },
        };
      }
      return await adapter.multiStep(creds, marker, toolResult, this.buildProbeContext());
    } catch (error: unknown) {
      return {
        status: 'fail',
        notes: error instanceof Error ? error.message : String(error),
        evidence: {
          providerId: creds.providerId,
          family: creds.family,
          autoCertified: false,
        },
      };
    }
  }

  private resolveSelection(): UserProviderSelection {
    return resolveUserProviderSelection({
      projectRoot: this.options.projectRoot,
      env: this.options.env,
    });
  }

  private runtime(providerId: string): LiveLlmRuntime {
    return this.options.runtimeFactory?.(providerId) || new LlmRuntimeService(providerId);
  }

  private async runRuntimeProbe(selection: UserProviderSelection): Promise<LiveHarnessResult> {
    const providerId = String(selection.providerId || '').trim();
    if (!providerId) return this.blockedRuntimeResult(selection, this.t('no_selected_provider', 'No user-selected provider.'));
    try {
      const result = await this.runtime(providerId).chatDetailed([
        { role: 'user', content: `Reply with exactly ${LIVE_PROBE_TOKEN} and nothing else.` },
      ], [], {
        providerName: providerId,
        ...(selection.modelId ? { modelName: selection.modelId } : {}),
        allowFallback: false,
      });
      const exact = String(result.response.content || '').trim() === LIVE_PROBE_TOKEN;
      return {
        status: exact ? 'pass' : 'fail',
        notes: exact
          ? this.t('runtime_probe_pass', 'Live {provider} probe passed through the production LLM runtime.', { provider: providerId })
          : this.t('runtime_probe_token_mismatch', 'Provider {provider} replied, but did not return the exact certification token.', { provider: providerId }),
        evidence: this.runtimeEvidence(result, { exactToken: exact, runtimePath: true }),
      };
    } catch (error: unknown) {
      return this.runtimeFailure(selection, error, 'probe');
    }
  }

  private async runRuntimeMultiStep(selection: UserProviderSelection): Promise<LiveHarnessResult> {
    const providerId = String(selection.providerId || '').trim();
    if (!providerId) return this.blockedRuntimeResult(selection, this.t('no_selected_provider', 'No user-selected provider.'));
    const marker = `MS-${crypto.randomBytes(6).toString('hex')}`;
    const tools: ToolDefinition[] = [{
      name: 'zavorth_live_marker',
      description: 'Return a deterministic, read-only certification marker.',
      category: 'read-only',
      dangerLevel: 'safe',
      requiresPermission: false,
      parameters: { type: 'object', properties: {}, required: [] },
    }];
    const messages: ChatMessage[] = [{
      role: 'user',
      content:
        `Call zavorth_live_marker exactly once. After receiving its result, reply exactly: ${LIVE_MULTI_STEP_TOKEN} followed by the marker value from the tool result (nothing else).`,
    }];
    const options = {
      providerName: providerId,
      ...(selection.modelId ? { modelName: selection.modelId } : {}),
      allowFallback: false,
      toolPolicy: {
        requestedTools: ['zavorth_live_marker'],
        approvedToolIds: ['zavorth_live_marker'],
        approvalGranted: true,
        exposedTools: [{ id: 'zavorth_live_marker', risk: 'safe', requiresApproval: false }],
      },
    };
    try {
      const runtime = this.runtime(providerId);
      const first = await runtime.chatDetailed(messages, tools, options);
      const toolCall = first.response.toolCalls?.find((call) => call.name === 'zavorth_live_marker');
      if (!toolCall) {
        return {
          status: 'fail',
          notes: this.t('runtime_tool_missing', 'Provider {provider} did not issue the required tool call.', { provider: providerId }),
          evidence: this.runtimeEvidence(first, { runtimePath: true, toolCallObserved: false, autoCertified: false }),
        };
      }
      messages.push({ role: 'assistant', content: first.response.content || '', toolCalls: first.response.toolCalls });
      messages.push({
        role: 'tool',
        content: JSON.stringify({ marker, readOnly: true }),
        toolCallId: toolCall.id,
        toolName: toolCall.name,
      });
      let second = await runtime.chatDetailed(messages, tools, options);
      let finalText = String(second.response.content || '');
      if (!multiStepTextPasses(finalText, marker)) {
        messages.push({ role: 'assistant', content: finalText || '(empty)' });
        messages.push({
          role: 'user',
          content: `Read the marker from the tool result only. Reply with exactly: ${LIVE_MULTI_STEP_TOKEN} and that marker value.`,
        });
        second = await runtime.chatDetailed(messages, tools, options);
        finalText = String(second.response.content || '');
      }
      const exact = multiStepTextPasses(finalText, marker);
      return {
        status: exact ? 'pass' : 'fail',
        notes: exact
          ? this.t('runtime_multi_pass', 'Live multi-step tool round passed through the production runtime with {provider}.', { provider: providerId })
          : this.t('runtime_multi_token_mismatch', 'Provider {provider} completed a tool round but missed the exact final token.', { provider: providerId }),
        evidence: this.runtimeEvidence(second, {
          runtimePath: true,
          autoCertified: exact,
          toolCallObserved: true,
          toolName: toolCall.name,
          toolRounds: 2,
          marker,
        }),
      };
    } catch (error: unknown) {
      return this.runtimeFailure(selection, error, 'multi-step');
    }
  }

  private runtimeEvidence(result: LlmRuntimeResult, extra: Record<string, unknown>): Record<string, unknown> {
    return {
      providerId: result.providerName,
      modelId: result.modelName,
      fallbackUsed: result.route.fallbackUsed,
      attempts: result.route.attempts.map((attempt) => ({
        providerName: attempt.providerName,
        status: attempt.status,
        fallback: attempt.fallback,
        durationMs: attempt.durationMs,
      })),
      ...extra,
    };
  }

  private blockedRuntimeResult(selection: UserProviderSelection, notes: string): LiveHarnessResult {
    return {
      status: 'blocked',
      notes,
      evidence: { providerId: selection.providerId, configured: selection.configured, runtimePath: true },
    };
  }

  private runtimeFailure(selection: UserProviderSelection, error: unknown, stage: string): LiveHarnessResult {
    const message = error instanceof Error ? error.message : String(error);
    const missingConfiguration = hasAnyLowercaseFragment(message, ['api key', 'credential', 'not configured', 'not available', 'unavailable', 'no provider']);
    const rateLimited = looksLikeRateLimit(message);
    const base = this.t('runtime_failure', '{stage} via production runtime: {message}', {
      stage,
      message: redact(message),
    });
    const notes = rateLimited ? `${base} Rate limited / quota exhausted (429). Retry with an alternate provider or API key — do not treat as multi-step pass.`
      : base;
    return {
      status: missingConfiguration ? 'blocked' : 'fail',
      notes,
      evidence: {
        providerId: selection.providerId,
        configured: selection.configured,
        runtimePath: true,
        stage,
        rateLimited,
      },
    };
  }

  private t(key: string, fallback: string, vars?: Record<string, string>): string {
    return this.i18n.t(`services.live_smartness.${key}`, { fallback, vars });
  }

  private buildProbeContext(): LiveProbeRequestContext {
    return {
      requestWithRateLimitRetry: (req: LiveHttpRequest) => this.requestWithRateLimitRetry(req),
      modelCascade: (family: LiveProviderFamily, preferredModel: string | null | undefined, enabled: boolean) =>
        this.modelCascade(family, preferredModel, enabled),
      requestedModel: (family: LiveProviderFamily, modelId: string | null | undefined) =>
        this.requestedModel(family, modelId),
      enableModelFallbackOnRateLimit: this.options.enableModelFallbackOnRateLimit !== false,
      env: this.options.env || process.env,
      t: (key: string, fallback: string, vars?: Record<string, string>) => this.t(key, fallback, vars),
    };
  }








}

function hasAnyLowercaseFragment(value: string, fragments: string[]): boolean {
  const lower = String(value || '').toLowerCase();
  return fragments.some((fragment) => lower.includes(fragment));
}
