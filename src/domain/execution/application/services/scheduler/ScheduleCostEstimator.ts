import { DynamicModelCatalogService } from '../../../../providers/catalog/DynamicModelCatalogService.js';

export interface ScheduleCostEstimateInput {
  readonly cron: string;
  readonly prompt: string;
  readonly modelId?: string | undefined;
  readonly provider?: string | undefined;
  readonly expectedOutputTokens?: number | undefined;
}

export interface ScheduleCostEstimateResult {
  readonly cron: string;
  readonly modelId: string;
  readonly provider: string;
  readonly runsPerMonth: number;
  readonly estimatedInputTokens: number;
  readonly estimatedOutputTokens: number;
  readonly estimatedCostPerRunUsd: number;
  readonly estimatedMonthlyCostUsd: number;
  readonly pricingSource: 'catalog' | 'default';
}

const DEFAULT_SYSTEM_OVERHEAD_TOKENS = 1200;
const DEFAULT_OUTPUT_TOKENS = 600;
const DEFAULT_INPUT_USD_PER_1M = 2.5;
const DEFAULT_OUTPUT_USD_PER_1M = 10.0;

/**
 * Estimates monthly run count from a standard 5-field cron expression
 * (`minute hour dom month dow`).
 */
export function estimateRunsPerMonthFromCron(cron: string): number {
  const fields = cron.trim().split(/\s+/);
  if (fields.length < 5) return 30;
  const [minute, hour, dom, , dow] = fields as [string, string, string, string, string];

  const countStep = (field: string, fullCount: number): number => {
    if (field === '*') return fullCount;
    const stepMatch = /^\*\/(\d+)$/.exec(field);
    if (stepMatch) {
      const step = Math.max(1, Number(stepMatch[1]));
      return Math.max(1, Math.floor(fullCount / step));
    }
    if (field.includes(',')) {
      return Math.max(1, field.split(',').filter(Boolean).length);
    }
    const rangeMatch = /^(\d+)-(\d+)$/.exec(field);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      return Math.max(1, end - start + 1);
    }
    return 1;
  };

  const minutesPerHour = countStep(minute, 60);
  const hoursPerDay = countStep(hour, 24);
  const runsPerDay = minutesPerHour * hoursPerDay;

  if (dow !== '*' && dom === '*') {
    const daysPerWeek = countStep(dow, 7);
    return Math.max(1, Math.round(runsPerDay * daysPerWeek * 4.33));
  }
  const daysPerMonth = countStep(dom, 30);
  return Math.max(1, runsPerDay * daysPerMonth);
}

/**
 * Computes a real cost estimate for a scheduled task using live model pricing
 * from `DynamicModelCatalogService` and actual cron + prompt token counts.
 */
export function estimateScheduleCost(input: ScheduleCostEstimateInput): ScheduleCostEstimateResult {
  const modelId = input.modelId?.trim() || 'default';
  const provider = input.provider?.trim() || 'auto';
  const runsPerMonth = estimateRunsPerMonthFromCron(input.cron);
  const promptTokens = Math.max(16, Math.ceil(input.prompt.trim().length / 4));
  const estimatedInputTokens = DEFAULT_SYSTEM_OVERHEAD_TOKENS + promptTokens;
  const estimatedOutputTokens = Math.max(64, input.expectedOutputTokens ?? DEFAULT_OUTPUT_TOKENS);

  let inputPer1M = DEFAULT_INPUT_USD_PER_1M;
  let outputPer1M = DEFAULT_OUTPUT_USD_PER_1M;
  let pricingSource: 'catalog' | 'default' = 'default';

  try {
    const meta = DynamicModelCatalogService.getModel(modelId, provider === 'auto' ? undefined : provider);
    if (meta?.cost && typeof meta.cost.input === 'number' && typeof meta.cost.output === 'number') {
      inputPer1M = meta.cost.input;
      outputPer1M = meta.cost.output;
      pricingSource = 'catalog';
    }
  } catch {
    pricingSource = 'default';
  }

  const perRun =
    (estimatedInputTokens / 1_000_000) * inputPer1M +
    (estimatedOutputTokens / 1_000_000) * outputPer1M;
  const monthly = perRun * runsPerMonth;

  return {
    cron: input.cron,
    modelId,
    provider,
    runsPerMonth,
    estimatedInputTokens,
    estimatedOutputTokens,
    estimatedCostPerRunUsd: Number(perRun.toFixed(5)),
    estimatedMonthlyCostUsd: Number(monthly.toFixed(2)),
    pricingSource,
  };
}
