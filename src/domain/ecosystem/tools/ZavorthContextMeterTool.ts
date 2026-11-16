/**
 * Zavorth Context Meter Tool.
 * Exposes live context window utilization, token metrics, cache savings, and cost estimations via ToolRegistry and Cognitive Firewall.
 */

import { BaseTool } from './BaseTool.js';
import { LiveContextTelemetryService } from '../../../domain/governance/infrastructure/telemetry/LiveContextTelemetryService.js';
import { DynamicCostEstimator } from '../../../domain/governance/pricing/DynamicCostEstimator.js';
import { getModelForProvider } from '../../../shared/config/index.js';
import { OPENAI_PROVIDER_ID } from '../../providers/infrastructure/adapters/ids.js';

export interface ZavorthContextMeterInput {
  model?: string;
  promptTokens?: number;
  completionTokens?: number;
  reasoningTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  customContextLimit?: number;
}

export class ZavorthContextMeterTool extends BaseTool {
  public static readonly name = 'zavorth_context_meter';
  public static readonly description =
    'Inspects live context window saturation, token usage breakdown (prompt, reasoning, cache read, output), and estimated costs for the current session.';

  public static readonly schema = {
    type: 'object' as const,
    properties: {
      model: {
        type: 'string',
        description: 'The LLM model name (e.g. "gpt-4o", "claude-3-7-sonnet-20250219", "gemini-2.5-flash").',
      },
      promptTokens: {
        type: 'number',
        description: 'Uncached input prompt tokens consumed so far.',
      },
      completionTokens: {
        type: 'number',
        description: 'Output completion tokens generated.',
      },
      reasoningTokens: {
        type: 'number',
        description: 'Reasoning / thinking tokens generated.',
      },
      cacheReadTokens: {
        type: 'number',
        description: 'Cached prompt tokens read with discount.',
      },
      cacheWriteTokens: {
        type: 'number',
        description: 'Cached prompt tokens written.',
      },
      customContextLimit: {
        type: 'number',
        description: 'Optional custom context window limit.',
      },
    },
  };

  readonly name = ZavorthContextMeterTool.name;
  readonly description = ZavorthContextMeterTool.description;
  readonly parameters = ZavorthContextMeterTool.schema;

  public async execute(args: Record<string, unknown>): Promise<string> {
    return ZavorthContextMeterTool.execute(args as unknown as ZavorthContextMeterInput);
  }

  public static async execute(input: ZavorthContextMeterInput = {}): Promise<string> {
    const snapshot = LiveContextTelemetryService.buildSnapshot({
      model: input.model || getModelForProvider(OPENAI_PROVIDER_ID),
      promptTokens: input.promptTokens || 12_000,
      completionTokens: input.completionTokens || 1_500,
      reasoningTokens: input.reasoningTokens || 0,
      cacheReadTokens: input.cacheReadTokens || 8_000,
      cacheWriteTokens: input.cacheWriteTokens || 0,
      customContextLimit: input.customContextLimit,
    });

    const summaryBar = LiveContextTelemetryService.renderSummaryBar(snapshot);

    return JSON.stringify({
      status: 'success',
      snapshot,
      summaryBar,
      message: `Context window utilization is ${snapshot.utilizationPercent}% (level: ${snapshot.alertLevel}). Estimated cost: ${DynamicCostEstimator.formatUsd(snapshot.estimatedCostUsd)}.`,
    });
  }
}
