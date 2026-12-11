import type { TranslationProviderBridge } from './ZavorthOnDemandTranslationService.js';
import { ZavorthLlmRuntimeService } from '../../domain/providers/application/services/ZavorthLlmRuntimeService.js';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { logger } from '../../logger.js';

/**
 * Reasoning models exceed the OpenAI-compat protocol default fetch budget
 * (60s) on dense translation chunks. The budget adapts at runtime: it scales
 * with the observed worst-case duration per payload bucket, so small chunks do
 * not needlessly inherit a 5-minute ceiling and dense chunks stop aborting.
 * ZAVORTH_I18N_LLM_TIMEOUT_MS is a hard manual override; the env is read per
 * call so long-running generator processes pick changes up without restart.
 */
export const DEFAULT_I18N_LLM_TIMEOUT_MS = 300_000;
const MIN_I18N_LLM_TIMEOUT_MS = 120_000;
const MAX_I18N_LLM_TIMEOUT_MS = 900_000;

/** payload-size bucket (1 KiB granularity) so budgets track input density */
export function latencyBucket(payloadLength: number): number {
  return Math.max(1, Math.ceil(payloadLength / 1024));
}

/** Pure: observed durations feed the budget; unseen buckets fall back to default. */
export function computeAdaptiveTimeoutMs(
  payloadLength: number,
  observedMaxMsByBucket: ReadonlyMap<number, number>,
): number {
  const bucket = latencyBucket(payloadLength);
  const observed = observedMaxMsByBucket.get(bucket);
  if (observed === undefined) {
    return DEFAULT_I18N_LLM_TIMEOUT_MS;
  }
  return Math.min(MAX_I18N_LLM_TIMEOUT_MS, Math.max(MIN_I18N_LLM_TIMEOUT_MS, Math.ceil(observed * 2)));
}

const observedMaxMsByBucket = new Map<number, number>();
let ledgerLoaded = false;

function latencyLedgerPath(): string {
  return process.env.ZAVORTH_I18N_LATENCY_LEDGER ?? path.join(os.homedir(), '.zavorth', 'locales', '.i18n-latency-ledger.json');
}

/**
 * Reasoning-model latency varies per route and payload density; the ledger
 * survives process restarts so a fresh CLI inherits the learned budget instead
 * of paying the blind 60s abort once per dense section again.
 */
function loadLatencyLedger(): void {
  if (ledgerLoaded) {
    return;
  }
  ledgerLoaded = true;
  try {
    const raw = fs.readFileSync(latencyLedgerPath(), 'utf8');
    const parsed = JSON.parse(raw) as { buckets?: Record<string, number> };
    for (const [bucket, maxMs] of Object.entries(parsed.buckets ?? {})) {
      const index = Number(bucket);
      if (Number.isFinite(index) && Number.isFinite(maxMs) && maxMs > 0) {
        observedMaxMsByBucket.set(index, maxMs);
      }
    }
  } catch (error) { logger.debug('Missing or unreadable ledger is fine: first observed latency seeds it.', error); }
}

function persistLatencyLedger(): void {
  try {
    fs.mkdirSync(path.dirname(latencyLedgerPath()), { recursive: true });
    const buckets: Record<string, number> = {};
    for (const [bucket, maxMs] of observedMaxMsByBucket) {
      buckets[String(bucket)] = maxMs;
    }
    fs.writeFileSync(latencyLedgerPath(), JSON.stringify({ buckets }), 'utf8');
  } catch (error) { logger.debug('Scorekeeping must never break translation; a lost observation only re-tunes later.', error); }
}

export function recordI18nLatencyObservation(payloadLength: number, durationMs: number): void {
  loadLatencyLedger();
  const bucket = latencyBucket(payloadLength);
  const current = observedMaxMsByBucket.get(bucket);
  if (current === undefined || durationMs > current) {
    observedMaxMsByBucket.set(bucket, durationMs);
    persistLatencyLedger();
  }
}

export function resolveI18nTimeoutMs(payloadLength: number): number {
  const raw = process.env.ZAVORTH_I18N_LLM_TIMEOUT_MS;
  if (raw !== undefined && raw.trim() !== '') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  loadLatencyLedger();
  return computeAdaptiveTimeoutMs(payloadLength, observedMaxMsByBucket);
}

/**
 * Provider-agnostic bridge from the on-demand localization pipeline to the
 * governed LLM runtime. Keeps catalog synthesis decoupled from any single
 * vendor: routing, fallback, and credentials stay owned by the runtime.
 */
export class ZavorthLlmTranslationBridge implements TranslationProviderBridge {
  private readonly runtime: ZavorthLlmRuntimeService;
  private readonly modelName?: string;
  private observedProviderName?: string;
  private observedModelName?: string;
  private promptCalls = 0;

  /**
   * The runtime can be injected so tests and alternative routing stacks stay
   * decoupled from the default governed LLM runtime. Provider and model stay
   * optional: when omitted the governed runtime picks its configured route.
   */
  public constructor(preferredProviderName?: string, modelName?: string, runtime?: ZavorthLlmRuntimeService) {
    this.runtime = runtime ?? new ZavorthLlmRuntimeService(preferredProviderName);
    this.modelName = modelName;
  }

  /**
   * Route facts observed on the most recent completed provider call, plus the
   * total number of prompt invocations (failed attempts included). Callers
   * report only what they observe here — never a route that did not run.
   */
  public getLastRoute(): { providerName?: string; modelName?: string; calls: number } {
    return {
      ...(this.observedProviderName ? { providerName: this.observedProviderName } : {}),
      ...(this.observedModelName ? { modelName: this.observedModelName } : {}),
      calls: this.promptCalls,
    };
  }

  public async completePrompt(prompt: string): Promise<string> {
    this.promptCalls += 1;
    this.emitPromptDebug(prompt);
    const timeoutMs = resolveI18nTimeoutMs(prompt.length);
    const startedAt = Date.now();
    const result = await this.runtime.synthesize(
      'You are a precise localization engine. Follow the user instruction exactly and output only the requested payload.',
      prompt,
      {
        temperature: 0.2,
        ...(this.modelName ? { modelName: this.modelName } : {}),
        timeoutMs,
      },
    );
    recordI18nLatencyObservation(prompt.length, Date.now() - startedAt);
    this.observedProviderName = result.providerName;
    this.observedModelName = result.modelName ?? undefined;
    return result.content;
  }

  /**
   * ZAVORTH_I18N_DEBUG is the only window into the real prompt: set it to any
   * truthy value and every prompt this bridge sends lands on stderr, capped
   * at 600 characters so long catalog payloads stay log-readable.
   */
  private emitPromptDebug(prompt: string): void {
    if (!process.env.ZAVORTH_I18N_DEBUG) {
      return;
    }
    const clipped = prompt.length > 600 ? `${prompt.slice(0, 600)}…[truncated]` : prompt;
    process.stderr.write(`[i18n:debug:prompt] ${clipped}\n`);
  }
}
