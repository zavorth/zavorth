/**
 * Cost Estimator — Dynamic pre-flight cost estimation for LLM requests.
 * Uses DynamicCostEstimator to calculate exact token-based costs from models.json schema.
 *
 * @module shared/utils/costEstimator
 */

import { DynamicCostEstimator } from "../../../../domain/governance/pricing/DynamicCostEstimator.js";

type JsonRecord = Record<string, unknown>;

export interface CostEstimateParams {
  model: string;
  inputTokens: number;
  maxOutputTokens?: number;
  pricingOverrides?: { input?: number; output?: number; cache_read?: number; cache_write?: number; reasoning?: number };
}

export interface CostEstimateResult {
  model: string;
  inputTokens: number;
  outputTokens: number;
  inputCost: number | null;
  outputCost: number | null;
  totalCost: number | null;
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): JsonRecord {
  return isRecord(value) ? value : {};
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function firstNumber(values: unknown[], fallback: number): number {
  for (const value of values) {
    const parsed = toFiniteNumber(value);
    if (parsed !== null) return parsed;
  }
  return fallback;
}

/**
 * Rough token estimation from text.
 * Uses ~4 chars per token canonical approximation.
 */
export function estimateTokens(text?: string | null): number {
  return DynamicCostEstimator.estimateTextTokens(text);
}

/**
 * Estimate input tokens from a chat completion request body.
 */
export function estimateInputTokens(body: unknown): number {
  if (!body) return 0;
  const record = asRecord(body);
  let total = 0;

  if (typeof record.system === "string") total += estimateTokens(record.system);

  if (Array.isArray(record.messages)) {
    for (const rawMessage of record.messages) {
      const message = asRecord(rawMessage);
      if (typeof message.content === "string") {
        total += estimateTokens(message.content);
      } else if (Array.isArray(message.content)) {
        for (const rawPart of message.content) {
          const part = asRecord(rawPart);
          if (part.type === "text" && typeof part.text === "string") {
            total += estimateTokens(part.text);
          }
        }
      }
      total += 4;
    }
  }

  return total;
}

/**
 * Estimate the cost of a request given a model.
 */
export function estimateCost(params: CostEstimateParams): CostEstimateResult {
  const { model, inputTokens, maxOutputTokens = 1000, pricingOverrides } = params;

  const result = DynamicCostEstimator.calculate({
    modelId: model,
    inputTokens,
    outputTokens: maxOutputTokens,
    pricingOverrides,
  });

  const inputCost = result.totalCostUsd === null
    ? null
    : Number(((inputTokens * result.rates.input) / 1_000_000).toFixed(6));
  const outputCost = result.totalCostUsd === null
    ? null
    : Number(((maxOutputTokens * result.rates.output) / 1_000_000).toFixed(6));

  return {
    model,
    inputTokens,
    outputTokens: maxOutputTokens,
    inputCost,
    outputCost,
    totalCost: result.totalCostUsd,
  };
}

/**
 * Format a cost value for display.
 */
export function formatCost(usd: number | null): string {
  if (usd === null) return "Unknown";
  if (usd <= 0) return "$0.00";
  if (usd < 0.01) return `$${(usd * 100).toFixed(4)}¢`;
  return `$${usd.toFixed(4)}`;
}

/**
 * Quick pre-flight estimate: given a request body and model, return estimated cost.
 */
export function preflightEstimate(
  body: unknown,
  model: string,
  pricingOverrides?: CostEstimateParams["pricingOverrides"]
) {
  const inputTokens = estimateInputTokens(body);
  const record = asRecord(body);
  const maxOutput = firstNumber([record.max_tokens, record.maxOutputTokens], 1000);
  const result = estimateCost({ model, inputTokens, maxOutputTokens: maxOutput, pricingOverrides });

  return {
    ...result,
    formatted: formatCost(result.totalCost),
  };
}
