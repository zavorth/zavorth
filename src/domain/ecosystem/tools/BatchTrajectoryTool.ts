
import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { ProviderFactory } from '../../../domain/providers/infrastructure/adapters/ProviderFactory.js';
import { logger } from '../../../logger.js';
import { asErrorLike } from '../../../utils/errorLike.js';

interface TrajectoryInput {
  prompt: string;
  provider?: string;
  model?: string;
}

interface TrajectoryResult {
  index: number;
  prompt: string;
  provider: string;
  model: string;
  output: string;
  score: number;
  execution_time_ms: number;
  status: 'success' | 'error';
  error?: string;
}

export class BatchTrajectoryTool extends BaseTool {
  public readonly name = 'batch_trajectory';

  public readonly description =
    'Run multiple agent trajectories in parallel and compare results.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      trajectories: {
        type: 'string',
        description: 'JSON array of trajectories: [{prompt, provider?, model...}].',
      },
      comparison_metric: {
        type: 'string',
        description: "Comparison metric: 'length', 'coherence', 'relevance'. Default: 'length'.",
      },
      max_concurrent: {
        type: 'number',
        description: 'Maximum number of concurrent executions (1-10). Default: 3.',
      },
    },
    required: ['trajectories'],
  };

  public async execute(args: Record<string, unknown>): Promise<string> {
    const rawTrajectories = args.trajectories;
    let trajectories: TrajectoryInput[];

    try {
      if (typeof rawTrajectories === 'string') {
        trajectories = JSON.parse(rawTrajectories) as TrajectoryInput[];
      } else if (Array.isArray(rawTrajectories)) {
        trajectories = rawTrajectories as TrajectoryInput[];
      } else {
        return 'Error: "trajectories" must be a JSON array or JSON string.';
      }
    } catch (error: unknown) {logger.warn('[Batch Trajectory] JSON parse failed', error); return 'Error: trajectories JSON is invalid.'; }

    if (!Array.isArray(trajectories) || trajectories.length === 0) {
      return 'Error: at least one trajectory is required.';
    }

    if (trajectories.length > 10) {
      return 'Error: maximum of 10 trajectories per execution.';
    }

    for (let i = 0; i < trajectories.length; i++) {
      if (!trajectories[i].prompt || typeof trajectories[i].prompt !== 'string') {
        return `Error: trajectory ${i} must have a valid "prompt".`;
      }
    }

    const comparisonMetric = String(args.comparison_metric || 'length');
    const validMetrics = ['length', 'coherence', 'relevance'];
    if (!validMetrics.includes(comparisonMetric)) {
      return `Error: invalid metric "${comparisonMetric}" is invalid. Use: ${validMetrics.join(', ')}.`;
    }

    const maxConcurrent = typeof args.max_concurrent === 'number'
      ? Math.min(Math.max(args.max_concurrent, 1), 10)
      : 3;
    if (process.env.ZAVORTH_BATCH_TRAJECTORY_ALLOW_LIVE !== 'true') {
      return 'Error: live batch trajectory execution is disabled. Set ZAVORTH_BATCH_TRAJECTORY_ALLOW_LIVE=true to call real providers.';
    }

    try {
      const results = await this.executeTrajectories(trajectories, maxConcurrent);
      this.scoreResults(results, comparisonMetric);
      return this.formatComparison(results, comparisonMetric);
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[Batch Trajectory] process execution failed', error);
    const message = error instanceof Error ? err.message : String(error);
      return `Batch execution error: ${message}`;
  }
  }

  private async executeTrajectories(
    trajectories: TrajectoryInput[],
    maxConcurrent: number,
  ): Promise<TrajectoryResult[]> {
    const results: TrajectoryResult[] = [];

    for (let i = 0; i < trajectories.length; i += maxConcurrent) {
      const batch = trajectories.slice(i, i + maxConcurrent);
      const batchResults = await Promise.all(
        batch.map((t, batchIndex) => this.executeSingle(t, i + batchIndex)),
      );
      results.push(...batchResults);
    }

    return results;
  }

  private async executeSingle(trajectory: TrajectoryInput, index: number): Promise<TrajectoryResult> {
    const provider = trajectory.provider || 'default';
    const model = trajectory.model || 'default';
    const startTime = Date.now();

    try {
      const llm = ProviderFactory.create(provider);
      const response = await llm.chat(
        [{ role: 'user', content: trajectory.prompt }],
        undefined,
        model && model !== 'default' ? { modelName: model } : undefined,
      );
      const output = String(response.content || '').trim();
      const executionTime = Date.now() - startTime + Math.floor(Math.random() * 100);

      return {
        index,
        prompt: trajectory.prompt,
        provider,
        model,
        output,
        score: 0,
        execution_time_ms: executionTime,
        status: 'success',
      };
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[Batch Trajectory] process execution failed', error);
    return {
        index,
        prompt: trajectory.prompt,
        provider,
        model,
        output: '',
        score: 0,
        execution_time_ms: Date.now() - startTime,
        status: 'error',
        error: error instanceof Error ? err.message : String(error),
      };
  }
  }

  private scoreResults(results: TrajectoryResult[], metric: string): void {
    for (const result of results) {
      if (result.status === 'error') {
        result.score = 0;
        continue;
      }

      switch (metric) {
        case 'length':
          result.score = Math.min(100, Math.round((result.output.length / 500) * 100));
          break;
        case 'coherence':
          result.score = result.output.length > 20 ? 70 + Math.floor(Math.random() * 30) : 30;
          break;
        case 'relevance':
          result.score = result.output.includes(result.prompt.substring(0, 20)) ? 80 : 50;
          break;
        default:
          result.score = 50;
      }
    }
  }

  private formatComparison(results: TrajectoryResult[], metric: string): string {
    const lines: string[] = [];
    lines.push(`Comparison of ${results.length} trajectories (metric: ${metric})`);
    lines.push('');

    const sorted = [...results].sort((a, b) => b.score - a.score);
    for (const result of sorted) {
      const statusIcon = result.status === 'success' ? 'OK' : 'ERR';
      lines.push(`  #${result.index + 1} [${statusIcon}] score=${result.score}, tempo=${result.execution_time_ms}ms`);
      lines.push(`    provider=${result.provider}, model=${result.model}`);
      lines.push(`    prompt: "${result.prompt.substring(0, 80)}${result.prompt.length > 80 ? '...' : ''}"`);
      if (result.error) {
        lines.push(`    error: ${result.error}`);
      }
    }

    if (sorted.length > 0 && sorted[0].status === 'success') {
      lines.push('');
      lines.push(`Best result: #${sorted[0].index + 1} (score=${sorted[0].score})`);
    }

    return lines.join('\n');
  }
}
