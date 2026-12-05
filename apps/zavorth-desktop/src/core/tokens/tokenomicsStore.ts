import { atom, computed } from 'nanostores';

export type ReasoningPhase =
  | 'idle'
  | 'analyzing'
  | 'planning'
  | 'executing'
  | 'reflecting'
  | 'synthesizing';

export type CompressionTechnique = 'none' | 'intra_turn' | 'output_filter' | 'context_compaction';

export type ExhaustionRiskLevel = 'low' | 'moderate' | 'critical';

export interface TokenUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
  readonly totalTokens: number;
}

export interface TokenSavings {
  readonly originalTokens: number;
  readonly compactedTokens: number;
  readonly savedTokens: number;
  readonly savingsPercentage: number;
  readonly compressionTechnique: CompressionTechnique;
}

export interface ContextWindowProjections {
  readonly contextLimitTokens: number;
  readonly usedTokens: number;
  readonly remainingTokens: number;
  readonly usagePercentage: number;
  readonly exhaustionRisk: ExhaustionRiskLevel;
}

export interface ReasoningTelemetry {
  readonly turnId: string;
  readonly sessionId: string;
  readonly model: string;
  readonly phase: ReasoningPhase;
  readonly elapsedMs: number;
  readonly tokensPerSecond: number;
  readonly usage: TokenUsage;
  readonly savings: TokenSavings;
  /** `null` when neither the provider nor the reference table supplies a price. */
  readonly estimatedCostUsd: number | null;
  readonly isThinkingActive: boolean;
  readonly thinkingContent?: string;
}

export interface TurnTokenomicsRecord {
  readonly turnId: string;
  readonly sessionId: string;
  readonly model: string;
  readonly usage: TokenUsage;
  readonly savings: TokenSavings;
  readonly projections: ContextWindowProjections;
  /** `null` when the price is unknown; never a fabricated zero. */
  readonly costUsd: number | null;
  readonly durationMs: number;
  readonly timestamp: number;
}

export interface SessionCumulativeTokenomics {
  readonly sessionId: string;
  readonly totalInputTokens: number;
  readonly totalOutputTokens: number;
  readonly totalCacheReadTokens: number;
  readonly totalTokens: number;
  /** `null` when any recorded turn lacks price evidence. */
  readonly totalCostUsd: number | null;
  readonly totalSavedTokens: number;
  readonly turnsCount: number;
}

export interface ModelPricingRates {
  readonly inputPerMillionUsd: number;
  readonly outputPerMillionUsd: number;
  readonly cacheReadPerMillionUsd: number;
  readonly contextWindowTokens: number;
}

export interface GatewaySessionUsageInput {
  readonly sessionId: string;
  readonly model?: string;
  readonly turnId?: string;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens?: number;
  readonly cacheWriteTokens?: number;
  readonly totalTokens?: number;
  readonly estimatedCostUsd?: number;
}

const LOCAL_RATES: ModelPricingRates = {
  inputPerMillionUsd: 0,
  outputPerMillionUsd: 0,
  cacheReadPerMillionUsd: 0,
  contextWindowTokens: 32_000,
};

/** Used when the model has no reference price. Zero is a placeholder, not a quote. */
const UNKNOWN_MODEL_RATES: ModelPricingRates = {
  inputPerMillionUsd: 0,
  outputPerMillionUsd: 0,
  cacheReadPerMillionUsd: 0,
  contextWindowTokens: 200_000,
};

/**
 * Static reference list prices shipped with the app, not live provider quotes.
 * They may lag provider pricing, so every derived number is labeled an estimate
 * in the UI, and a model without an entry produces no cost at all.
 */
const REFERENCE_MODEL_RATES = new Map<string, ModelPricingRates>([
  ['claude-3-7-sonnet', { inputPerMillionUsd: 3.0, outputPerMillionUsd: 15.0, cacheReadPerMillionUsd: 0.3, contextWindowTokens: 200_000 }],
  ['claude-3-5-sonnet', { inputPerMillionUsd: 3.0, outputPerMillionUsd: 15.0, cacheReadPerMillionUsd: 0.3, contextWindowTokens: 200_000 }],
  ['claude-3-5-haiku', { inputPerMillionUsd: 0.8, outputPerMillionUsd: 4.0, cacheReadPerMillionUsd: 0.08, contextWindowTokens: 200_000 }],
  ['gpt-4o', { inputPerMillionUsd: 2.5, outputPerMillionUsd: 10.0, cacheReadPerMillionUsd: 1.25, contextWindowTokens: 128_000 }],
  ['gpt-4o-mini', { inputPerMillionUsd: 0.15, outputPerMillionUsd: 0.6, cacheReadPerMillionUsd: 0.075, contextWindowTokens: 128_000 }],
  ['gemini-2.5-pro', { inputPerMillionUsd: 1.25, outputPerMillionUsd: 5.0, cacheReadPerMillionUsd: 0.3125, contextWindowTokens: 1_000_000 }],
  ['gemini-2.0-flash', { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.4, cacheReadPerMillionUsd: 0.025, contextWindowTokens: 1_000_000 }],
  ['deepseek-r1', { inputPerMillionUsd: 0.55, outputPerMillionUsd: 2.19, cacheReadPerMillionUsd: 0.14, contextWindowTokens: 64_000 }],
  ['deepseek-v3', { inputPerMillionUsd: 0.14, outputPerMillionUsd: 0.28, cacheReadPerMillionUsd: 0.014, contextWindowTokens: 64_000 }],
  ['deepseek-v4', { inputPerMillionUsd: 0.14, outputPerMillionUsd: 0.28, cacheReadPerMillionUsd: 0.014, contextWindowTokens: 128_000 }],
]);

const customPricingRegistry = new Map<string, ModelPricingRates>();

function clampNonNegativeInt(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.floor(value);
}

function isLocalModelName(modelName: string): boolean {
  const normalized = modelName.trim().toLowerCase();
  return (
    normalized.length === 0 ||
    normalized.includes('local') ||
    normalized.includes('ollama') ||
    normalized.includes('lmstudio')
  );
}

function lookupPricingMap(map: ReadonlyMap<string, ModelPricingRates>, normalized: string): ModelPricingRates | undefined {
  const direct = map.get(normalized);
  if (direct) return direct;
  for (const [key, rates] of map.entries()) {
    if (normalized.endsWith(`/${key}`) || key.endsWith(`/${normalized}`) || normalized.includes(key)) {
      return rates;
    }
  }
  return undefined;
}

/** Resolves pricing rates and context window size for a model name. */
export function resolveModelPricingRates(modelName: string): ModelPricingRates {
  const normalized = (modelName ?? '').trim().toLowerCase();
  const custom = lookupPricingMap(customPricingRegistry, normalized);
  if (custom) return custom;
  if (isLocalModelName(normalized)) return LOCAL_RATES;
  return lookupPricingMap(REFERENCE_MODEL_RATES, normalized) ?? UNKNOWN_MODEL_RATES;
}

/**
 * True when a model has a reference price or is a free local runtime.
 *
 * False means the app has no price evidence for this model; callers must not
 * present the zero fallback as a real cost.
 */
export function hasKnownModelPricing(modelName: string): boolean {
  const normalized = (modelName ?? '').trim().toLowerCase();
  if (normalized.length === 0) return false;
  if (lookupPricingMap(customPricingRegistry, normalized)) return true;
  if (isLocalModelName(normalized)) return true;
  return lookupPricingMap(REFERENCE_MODEL_RATES, normalized) !== undefined;
}

/** Registers custom model pricing rates for cost estimation. */
export function registerModelPricingRates(modelName: string, rates: ModelPricingRates): void {
  const normalized = modelName.trim().toLowerCase();
  if (!normalized) return;
  customPricingRegistry.set(normalized, {
    inputPerMillionUsd: Math.max(0, rates.inputPerMillionUsd),
    outputPerMillionUsd: Math.max(0, rates.outputPerMillionUsd),
    cacheReadPerMillionUsd: Math.max(0, rates.cacheReadPerMillionUsd),
    contextWindowTokens: Math.max(1, Math.floor(rates.contextWindowTokens)),
  });
}

/**
 * Calculates estimated USD cost for a token usage record and model.
 *
 * Returns `null` when the model has no custom or reference price. A numeric
 * zero is reserved for genuinely free local runtimes.
 */
export function calculateTokenCostUsd(usage: TokenUsage, modelName: string): number | null {
  if (!hasKnownModelPricing(modelName)) return null;
  const rates = resolveModelPricingRates(modelName);
  const inputCost = (usage.inputTokens / 1_000_000) * rates.inputPerMillionUsd;
  const outputCost = (usage.outputTokens / 1_000_000) * rates.outputPerMillionUsd;
  const cacheCost = (usage.cacheReadTokens / 1_000_000) * rates.cacheReadPerMillionUsd;
  return Number((inputCost + outputCost + cacheCost).toFixed(6));
}

function buildUsage(input: Partial<TokenUsage>): TokenUsage {
  const inputTokens = clampNonNegativeInt(input.inputTokens);
  const outputTokens = clampNonNegativeInt(input.outputTokens);
  const cacheReadTokens = clampNonNegativeInt(input.cacheReadTokens);
  const cacheWriteTokens = clampNonNegativeInt(input.cacheWriteTokens);
  const computedTotal = inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens;
  const totalTokens = Math.max(computedTotal, clampNonNegativeInt(input.totalTokens));
  return { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, totalTokens };
}

function emptySavings(): TokenSavings {
  return {
    originalTokens: 0,
    compactedTokens: 0,
    savedTokens: 0,
    savingsPercentage: 0,
    compressionTechnique: 'none',
  };
}

/** Computes context window projections from token usage and model limit. */
export function computeContextProjections(usage: TokenUsage, modelName: string): ContextWindowProjections {
  const limit = resolveModelPricingRates(modelName).contextWindowTokens;
  const used = usage.totalTokens;
  const remaining = Math.max(0, limit - used);
  const percentage = limit > 0 ? Number(((used / limit) * 100).toFixed(1)) : 0;
  let exhaustionRisk: ExhaustionRiskLevel = 'low';
  if (percentage >= 90) exhaustionRisk = 'critical';
  else if (percentage >= 75) exhaustionRisk = 'moderate';
  return {
    contextLimitTokens: limit,
    usedTokens: used,
    remainingTokens: remaining,
    usagePercentage: percentage,
    exhaustionRisk,
  };
}

function computeTokensPerSecond(outputTokens: number, elapsedMs: number): number {
  if (elapsedMs <= 0 || outputTokens <= 0) return 0;
  return Number((outputTokens / (elapsedMs / 1000)).toFixed(1));
}

export const $activeReasoningTelemetry = atom<ReasoningTelemetry | null>(null);
export const $isReasoningExpanded = atom<boolean>(false);
export const $sessionTokenomicsHistory = atom<readonly TurnTokenomicsRecord[]>([]);
export const $sessionCumulativeSummary = atom<SessionCumulativeTokenomics | null>(null);

export const $currentContextProjections = computed($activeReasoningTelemetry, (telemetry) => {
  if (!telemetry) return null;
  return computeContextProjections(telemetry.usage, telemetry.model);
});

export const $contextExhaustionRisk = computed(
  $currentContextProjections,
  (projections): ExhaustionRiskLevel => projections?.exhaustionRisk ?? 'low',
);

interface ActiveTurnState {
  readonly turnId: string;
  readonly sessionId: string;
  readonly model: string;
  readonly startedAt: number;
  phase: ReasoningPhase;
  elapsedMs: number;
  usage: TokenUsage;
  savings: TokenSavings;
  isThinkingActive: boolean;
  thinkingContent?: string;
  explicitCostUsd?: number;
}

let activeTurn: ActiveTurnState | null = null;
let elapsedTimer: ReturnType<typeof setInterval> | null = null;

function stopElapsedTimer(): void {
  if (elapsedTimer !== null) {
    clearInterval(elapsedTimer);
    elapsedTimer = null;
  }
}

function publishActiveTurn(): void {
  if (!activeTurn) {
    $activeReasoningTelemetry.set(null);
    return;
  }
  const estimatedCostUsd =
    activeTurn.explicitCostUsd !== undefined
      ? activeTurn.explicitCostUsd
      : calculateTokenCostUsd(activeTurn.usage, activeTurn.model);
  $activeReasoningTelemetry.set({
    turnId: activeTurn.turnId,
    sessionId: activeTurn.sessionId,
    model: activeTurn.model,
    phase: activeTurn.phase,
    elapsedMs: activeTurn.elapsedMs,
    tokensPerSecond: computeTokensPerSecond(activeTurn.usage.outputTokens, activeTurn.elapsedMs),
    usage: activeTurn.usage,
    savings: activeTurn.savings,
    estimatedCostUsd,
    isThinkingActive: activeTurn.isThinkingActive,
    ...(activeTurn.thinkingContent !== undefined ? { thinkingContent: activeTurn.thinkingContent } : {}),
  });
}

function summarizeSessionHistory(sessionId: string, history: readonly TurnTokenomicsRecord[]): SessionCumulativeTokenomics {
  const sessionTurns = history.filter((turn) => turn.sessionId === sessionId);
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalCacheReadTokens = 0;
  let totalTokens = 0;
  let totalCostUsd = 0;
  let costIncomplete = false;
  let totalSavedTokens = 0;

  for (const turn of sessionTurns) {
    totalInputTokens += turn.usage.inputTokens;
    totalOutputTokens += turn.usage.outputTokens;
    totalCacheReadTokens += turn.usage.cacheReadTokens;
    totalTokens += turn.usage.totalTokens;
    if (turn.costUsd === null) costIncomplete = true;
    else totalCostUsd += turn.costUsd;
    totalSavedTokens += turn.savings.savedTokens;
  }

  return {
    sessionId,
    totalInputTokens,
    totalOutputTokens,
    totalCacheReadTokens,
    totalTokens,
    totalCostUsd:
      costIncomplete || sessionTurns.length === 0 ? null : Number(totalCostUsd.toFixed(6)),
    totalSavedTokens,
    turnsCount: sessionTurns.length,
  };
}

/** Starts telemetry tracking for a reasoning turn. */
export function startReasoningTurn(turnId: string, sessionId: string, model = 'default'): void {
  stopElapsedTimer();
  activeTurn = {
    turnId,
    sessionId,
    model,
    startedAt: Date.now(),
    phase: 'analyzing',
    elapsedMs: 0,
    usage: buildUsage({}),
    savings: emptySavings(),
    isThinkingActive: true,
  };
  publishActiveTurn();

  elapsedTimer = setInterval(() => {
    if (!activeTurn) return;
    activeTurn.elapsedMs = Math.max(0, Date.now() - activeTurn.startedAt);
    publishActiveTurn();
  }, 200);
}

/** Updates the active reasoning phase. */
export function updateReasoningPhase(phase: ReasoningPhase): void {
  if (!activeTurn) return;
  activeTurn.phase = phase;
  activeTurn.isThinkingActive = phase !== 'synthesizing' && phase !== 'idle';
  activeTurn.elapsedMs = Math.max(0, Date.now() - activeTurn.startedAt);
  publishActiveTurn();
}

/** Updates token counts for the active reasoning turn. */
export function updateReasoningUsage(delta: Partial<TokenUsage>): void {
  if (!activeTurn) return;
  activeTurn.usage = buildUsage({
    inputTokens: delta.inputTokens ?? activeTurn.usage.inputTokens,
    outputTokens: delta.outputTokens ?? activeTurn.usage.outputTokens,
    cacheReadTokens: delta.cacheReadTokens ?? activeTurn.usage.cacheReadTokens,
    cacheWriteTokens: delta.cacheWriteTokens ?? activeTurn.usage.cacheWriteTokens,
    totalTokens: delta.totalTokens,
  });
  activeTurn.elapsedMs = Math.max(0, Date.now() - activeTurn.startedAt);
  publishActiveTurn();
}

/** Records compaction savings on the active reasoning turn. */
export function recordCompactionSavings(
  originalTokens: number,
  compactedTokens: number,
  technique: Exclude<CompressionTechnique, 'none'>,
): void {
  if (!activeTurn) return;
  const orig = clampNonNegativeInt(originalTokens);
  const compact = clampNonNegativeInt(compactedTokens);
  const saved = Math.max(0, orig - compact);
  const pct = orig > 0 ? Number(((saved / orig) * 100).toFixed(1)) : 0;
  activeTurn.savings = {
    originalTokens: orig,
    compactedTokens: compact,
    savedTokens: saved,
    savingsPercentage: pct,
    compressionTechnique: technique,
  };
  publishActiveTurn();
}

/** Sets or updates thinking text for the active turn. */
export function setThinkingContent(content: string): void {
  if (!activeTurn) return;
  activeTurn.thinkingContent = content;
  publishActiveTurn();
}

/** Appends a delta onto the active turn's thinking content. */
export function appendThinkingDelta(delta: string): void {
  if (!activeTurn || !delta) return;
  activeTurn.thinkingContent = `${activeTurn.thinkingContent ?? ''}${delta}`;
  publishActiveTurn();
}

/** Ingests a gateway `session.usage` event into telemetry, turn history, and summary. */
export function recordGatewaySessionUsage(input: GatewaySessionUsageInput): TurnTokenomicsRecord {
  const model = input.model ?? activeTurn?.model ?? 'default';
  const usage = buildUsage({
    inputTokens: input.inputTokens,
    outputTokens: input.outputTokens,
    cacheReadTokens: input.cacheReadTokens ?? 0,
    cacheWriteTokens: input.cacheWriteTokens ?? 0,
    totalTokens: input.totalTokens,
  });

  if (!activeTurn || activeTurn.sessionId !== input.sessionId) {
    activeTurn = {
      turnId: input.turnId ?? `turn-${Date.now()}`,
      sessionId: input.sessionId,
      model,
      startedAt: Date.now(),
      phase: 'idle',
      elapsedMs: 0,
      usage,
      savings: emptySavings(),
      isThinkingActive: false,
      explicitCostUsd: input.estimatedCostUsd,
    };
  } else {
    activeTurn.usage = usage;
    if (input.model) activeTurn = { ...activeTurn, model: input.model };
    if (input.estimatedCostUsd !== undefined) activeTurn.explicitCostUsd = input.estimatedCostUsd;
    activeTurn.elapsedMs = Math.max(0, Date.now() - activeTurn.startedAt);
  }
  publishActiveTurn();

  const costUsd =
    input.estimatedCostUsd !== undefined ? input.estimatedCostUsd : calculateTokenCostUsd(usage, model);
  const record: TurnTokenomicsRecord = {
    turnId: activeTurn.turnId,
    sessionId: input.sessionId,
    model,
    usage,
    savings: activeTurn.savings,
    projections: computeContextProjections(usage, model),
    costUsd,
    durationMs: activeTurn.elapsedMs,
    timestamp: Date.now(),
  };

  const nextHistory = [...$sessionTokenomicsHistory.get(), record];
  $sessionTokenomicsHistory.set(nextHistory);
  $sessionCumulativeSummary.set(summarizeSessionHistory(input.sessionId, nextHistory));
  return record;
}

/** Finalizes the active reasoning turn and appends it to session history. */
export function finishReasoningTurn(): TurnTokenomicsRecord | null {
  stopElapsedTimer();
  if (!activeTurn) return null;

  activeTurn.phase = 'idle';
  activeTurn.isThinkingActive = false;
  activeTurn.elapsedMs = Math.max(0, Date.now() - activeTurn.startedAt);
  publishActiveTurn();

  const costUsd =
    activeTurn.explicitCostUsd !== undefined
      ? activeTurn.explicitCostUsd
      : calculateTokenCostUsd(activeTurn.usage, activeTurn.model);
  const record: TurnTokenomicsRecord = {
    turnId: activeTurn.turnId,
    sessionId: activeTurn.sessionId,
    model: activeTurn.model,
    usage: activeTurn.usage,
    savings: activeTurn.savings,
    projections: computeContextProjections(activeTurn.usage, activeTurn.model),
    costUsd,
    durationMs: activeTurn.elapsedMs,
    timestamp: Date.now(),
  };

  const nextHistory = [...$sessionTokenomicsHistory.get(), record];
  $sessionTokenomicsHistory.set(nextHistory);
  $sessionCumulativeSummary.set(summarizeSessionHistory(activeTurn.sessionId, nextHistory));
  return record;
}

/** Recomputes cumulative tokenomics summary for a session from recorded turns. */
export function loadSessionTokenomicsSummary(sessionId: string): SessionCumulativeTokenomics {
  const summary = summarizeSessionHistory(sessionId, $sessionTokenomicsHistory.get());
  $sessionCumulativeSummary.set(summary);
  return summary;
}

/** Toggles whether reasoning telemetry details are expanded. */
export function toggleReasoningExpanded(): void {
  $isReasoningExpanded.set(!$isReasoningExpanded.get());
}

/** Resets all tokenomics state for unit tests. */
export function resetTokenomicsForTests(): void {
  stopElapsedTimer();
  activeTurn = null;
  customPricingRegistry.clear();
  $activeReasoningTelemetry.set(null);
  $isReasoningExpanded.set(false);
  $sessionTokenomicsHistory.set([]);
  $sessionCumulativeSummary.set(null);
}
