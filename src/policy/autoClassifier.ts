import type { IClassifierModel, PolicyContext } from './policyTypes.js';
import { UnifiedPolicyKernel, type UnifiedPolicyEvaluation } from './unifiedPolicyKernel.js';

export type AutoClassifierOptions = {
  kernel?: UnifiedPolicyKernel | null;
  classifierModel?: IClassifierModel | null;
  isSafeObservation?: ((toolName: string) => boolean) | null;
};

const SAFE_OBSERVATION_NAMES = new Set([
  'get_datetime',
  'read_file',
  'list_directory',
  'workspace.read',
  'workspace.list',
  'memory.read',
  'sessions.history',
  'sessions.list',
  'conversation_recall',
  'knowledge_recall',
  'session_search',
]);

function defaultSafeObservation(toolName: string): boolean {
  return SAFE_OBSERVATION_NAMES.has(String(toolName || '').toLowerCase());
}

/**
 * Auto classifier facade. Safe reads bypass the kernel for latency; everything
 * else flows through the unified kernel with an optional injected model.
 */
export class AutoClassifier {
  private readonly kernel: UnifiedPolicyKernel;
  private readonly isSafeObservation: (toolName: string) => boolean;

  constructor(options: AutoClassifierOptions = {}) {
    this.kernel = options.kernel || new UnifiedPolicyKernel({ classifierModel: options.classifierModel ?? null });
    this.isSafeObservation = options.isSafeObservation || defaultSafeObservation;
  }

  public classify(input: unknown): UnifiedPolicyEvaluation & { bypassed: boolean } {
    const context = input as PolicyContext;
    const toolName = String(context?.toolName || '');
    if (toolName && this.isSafeObservation(toolName) && this.hasNoSideEffectHint(context)) {
      const evaluation = this.kernel.evaluate(input);
      if (evaluation.decision.decision === 'hard_deny') return { ...evaluation, bypassed: false };
      return { ...evaluation, bypassed: evaluation.decision.decision === 'allow' };
    }
    return { ...this.kernel.evaluate(input), bypassed: false };
  }

  private hasNoSideEffectHint(context: PolicyContext): boolean {
    const capabilities = (context.capabilities || []).map((entry) => String(entry).toLowerCase());
    return !capabilities.some((entry) => entry === 'destructive' || entry === 'execution' || entry === 'shell' || entry === 'network' || entry === 'external-send' || entry === 'credential');
  }
}
