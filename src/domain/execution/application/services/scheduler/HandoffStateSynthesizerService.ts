import { ZavorthHandoffEnvelopeService } from '../../../../../application/services/ZavorthHandoffEnvelopeService.js';
import type { ContextCompactionMessage } from '../../../../../application/services/ContextCompactionService.js';
import type { ZavorthHandoffEnvelopeSnapshot } from '../../../../../contracts/runtime/ZavorthHandoffEnvelopeContract.js';
import { countTokens } from '../../../../../utils/tokenCounter.js';

export interface HandoffSynthesisInput {
  taskId: string;
  command: string;
  lastOutput?: string | null;
  lastStatus?: 'completed' | 'failed' | 'timed_out' | string | null;
  historyMessages?: ContextCompactionMessage[];
  modifiedPaths?: string[];
  activeMandate?: string;
  sessionId?: string | null;
}

export interface HandoffSynthesisResult {
  taskId: string;
  envelope: ZavorthHandoffEnvelopeSnapshot;
  transitionSummary: string;
  tokenMetrics: {
    cumulativeTokensBefore: number;
    handoffTokensAfter: number;
    tokensSaved: number;
    wasteReductionPercent: number;
  };
  compactedAt: string;
}

/**
 * Synthesizes compact handoff snapshots for periodic tasks,
 * eliminating cumulative token waste across successive watchdog runs.
 */
export class HandoffStateSynthesizerService {
  private readonly envelopeService: ZavorthHandoffEnvelopeService;
  private readonly taskSnapshots = new Map<string, HandoffSynthesisResult>();

  constructor(options: { envelopeService?: ZavorthHandoffEnvelopeService } = {}) {
    this.envelopeService = options.envelopeService || new ZavorthHandoffEnvelopeService();
  }

  public synthesize(input: HandoffSynthesisInput): HandoffSynthesisResult {
    const messages = input.historyMessages || [];
    const cumulativeText = messages.map((m) => m.content).join('\n') + (input.lastOutput ? `\n${input.lastOutput}` : '');
    const cumulativeTokensBefore = Math.max(300, countTokens(cumulativeText) + (messages.length * 40));

    const envelope = this.envelopeService.buildEnvelope({
      sessionId: input.sessionId || undefined,
      activeMandate: input.activeMandate || `Scheduled Watchdog Run: ${input.command}`,
      modifiedPaths: input.modifiedPaths || [],
      messages,
    });

    const lines: string[] = [
      `[HANDOFF COMPACTION] Task: ${input.taskId}`,
      `Command: ${input.command}`,
      `Last Status: ${input.lastStatus || 'completed'}`,
      `Active Mandate: ${input.activeMandate || input.command}`,
    ];

    if (input.lastOutput) {
      const trimmedOutput = input.lastOutput.length > 300
        ? `${input.lastOutput.slice(0, 290)}... [truncated]`
        : input.lastOutput;
      lines.push(`Key Findings: ${trimmedOutput}`);
    }

    if (input.modifiedPaths && input.modifiedPaths.length > 0) {
      lines.push(`Modified Paths: ${input.modifiedPaths.slice(0, 5).join(', ')}`);
    }

    const transitionSummary = lines.join('\n');
    const handoffTokensAfter = Math.max(35, countTokens(transitionSummary));
    const tokensSaved = Math.max(0, cumulativeTokensBefore - handoffTokensAfter);
    const wasteReductionPercent = cumulativeTokensBefore > 0
      ? Number(((tokensSaved / cumulativeTokensBefore) * 100).toFixed(1))
      : 0;

    const result: HandoffSynthesisResult = {
      taskId: input.taskId,
      envelope,
      transitionSummary,
      tokenMetrics: {
        cumulativeTokensBefore,
        handoffTokensAfter,
        tokensSaved,
        wasteReductionPercent,
      },
      compactedAt: new Date().toISOString(),
    };

    this.taskSnapshots.set(input.taskId, result);
    return result;
  }

  public getLatestSnapshot(taskId: string): HandoffSynthesisResult | null {
    return this.taskSnapshots.get(taskId) || null;
  }

  public clearSnapshot(taskId: string): void {
    this.taskSnapshots.delete(taskId);
  }
}

export const sharedHandoffSynthesizer = new HandoffStateSynthesizerService();
export function getHandoffStateSynthesizer(): HandoffStateSynthesizerService {
  return sharedHandoffSynthesizer;
}
