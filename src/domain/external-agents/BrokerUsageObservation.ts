/**
 * Broker Usage Observation (PLANO-5 L5).
 *
 * Real token usage and measured cost observed at the local credential broker proxy.
 * Replaces estimation with physical accounting from provider HTTP responses.
 *
 * Strictly typed (Zero any) and EN-First.
 */

export interface BrokerUsageObservation {
  readonly id: string;
  readonly grantId: string;
  readonly profileId: string;
  readonly providerId: string;
  readonly modelId?: string | null;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly costUsd: number;
  readonly timestamp: string;
  readonly upstreamStatusCode: number;
}

export interface ExtractedUsage {
  readonly modelId?: string | null;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly costUsd: number;
}

/**
 * Standard token-based cost estimator fallback if exact provider rates are unavailable.
 * Blended default: $3 per million input tokens ($0.000003), $15 per million output tokens ($0.000015).
 */
export function estimateCostUsd(
  inputTokens: number,
  outputTokens: number,
  modelId?: string | null,
): number {
  const model = String(modelId || '').toLowerCase();
  let inputRatePerM = 3.0;
  let outputRatePerM = 15.0;

  if (model.includes('mini') || model.includes('flash') || model.includes('haiku')) {
    inputRatePerM = 0.25;
    outputRatePerM = 1.0;
  } else if (model.includes('opus') || model.includes('o1')) {
    inputRatePerM = 15.0;
    outputRatePerM = 60.0;
  }

  const cost =
    (Math.max(0, inputTokens) / 1_000_000) * inputRatePerM +
    (Math.max(0, outputTokens) / 1_000_000) * outputRatePerM;

  return Math.round(cost * 1_000_000) / 1_000_000;
}
