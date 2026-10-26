import { clampReasoningEffort, type ReasoningEffort } from '../../providers/infrastructure/protocols/ModelCapabilities.js';
import type {
  ZavorthEffortLevel,
  ZavorthProviderReasoningEffort,
} from '../../../contracts/runtime/ZavorthEffortControlContract.js';
import { ZavorthEffortControlService } from '../../../application/services/ZavorthEffortControlService.js';

/** Session-scoped effort ladder from light to widest fanout. */
export const SESSION_EFFORT_ORDER: readonly ZavorthEffortLevel[] = ['low', 'standard', 'high', 'ultra-code'];

export type SessionEffortStepDirection = 'up' | 'down';

export interface SessionEffortStepOptions {
  /** Provider reasoning vocabulary; when present the provider effort is clamped to it. */
  readonly reasoningVocabulary?: readonly ReasoningEffort[] | null;
}

export interface SessionEffortLadderStep {
  readonly sessionId: string;
  readonly requestedLevel: ZavorthEffortLevel;
  readonly providerReasoningEffort: ZavorthProviderReasoningEffort;
  /** Effective provider effort after capability clamping; null when no vocabulary was supplied. */
  readonly clampedProviderEffort: ReasoningEffort | null;
  readonly clampedByCapabilities: boolean;
}

export type SessionEffortLadderRuntime = {
  /** Effort control facade; defaults to a stateless ZavorthEffortControlService instance. */
  readonly effortControl?: Pick<ZavorthEffortControlService, 'toProviderReasoningEffort'>;
};

/**
 * Per-session reasoning effort override. Stepping walks the Zavorth effort order
 * and reports the provider-facing effort, clamped to the model's real vocabulary
 * when capabilities are known.
 */
export class SessionEffortLadderService {
  private readonly overrides = new Map<string, ZavorthEffortLevel>();
  private readonly effortControl: Pick<ZavorthEffortControlService, 'toProviderReasoningEffort'>;

  constructor(runtime: SessionEffortLadderRuntime = {}) {
    this.effortControl = runtime.effortControl ?? new ZavorthEffortControlService();
  }

  /** Requested level for the session; null means the default (standard) is in effect. */
  public getRequestedLevel(sessionId: string): ZavorthEffortLevel | null {
    return this.overrides.get(sessionId) ?? null;
  }

  public setRequestedLevel(sessionId: string, level: ZavorthEffortLevel): ZavorthEffortLevel {
    this.overrides.set(sessionId, level);
    return level;
  }

  public step(
    sessionId: string,
    direction: SessionEffortStepDirection,
    options: SessionEffortStepOptions = {},
  ): SessionEffortLadderStep {
    const current = this.overrides.get(sessionId) ?? 'standard';
    const currentIndex = SESSION_EFFORT_ORDER.indexOf(current);
    const nextIndex = direction === 'up'
      ? Math.min(currentIndex + 1, SESSION_EFFORT_ORDER.length - 1)
      : Math.max(currentIndex - 1, 0);
    const requestedLevel = SESSION_EFFORT_ORDER[nextIndex];
    this.overrides.set(sessionId, requestedLevel);

    const providerReasoningEffort = this.effortControl.toProviderReasoningEffort(requestedLevel);
    if (options.reasoningVocabulary === undefined || options.reasoningVocabulary === null) {
      return {
        sessionId,
        requestedLevel,
        providerReasoningEffort,
        clampedProviderEffort: null,
        clampedByCapabilities: false,
      };
    }
    const clamped = clampReasoningEffort(providerReasoningEffort, options.reasoningVocabulary);
    return {
      sessionId,
      requestedLevel,
      providerReasoningEffort,
      clampedProviderEffort: clamped ?? null,
      clampedByCapabilities: clamped !== providerReasoningEffort,
    };
  }

  public clear(sessionId: string): void {
    this.overrides.delete(sessionId);
  }
}
