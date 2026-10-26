import {
  ZAVORTH_EXPERIENCE_LEARNING_DAEMON_VERSION,
  type ZavorthExperienceLearningCandidate,
  type ZavorthExperienceLearningDaemonSnapshot,
  type ZavorthExperienceLearningTurnInput,
} from '../../contracts/native/ZavorthNativeAutonomySpineContract.js';
import { addDays, clampConfidence, redactSensitiveText, stableId } from '../../domain/workspace/application/ZavorthNativeAutonomyShared.js';

type ExperienceLearningDaemonDeps = {
  now?: () => Date;
  recall?: (query: string) => Array<{ id: string; summary: string; evidenceRefs?: string[] }>;
};

import {
  SENSITIVE_USER_STATE_TERMS,
  POLICY_CHANGE_ACTION_TERMS,
  POLICY_CHANGE_TARGET_TERMS,
  PREFERENCE_SIGNAL_TERMS,
  PROCEDURE_SIGNAL_TERMS,
  buildTermPattern,
  buildActionTargetPattern,
} from '../../i18n/catalogs/adaptiveLearningLexicons.js';

// Detection matchers compiled from locale lexicon data — no language words in code.
const SENSITIVE_USER_MODEL = buildTermPattern(SENSITIVE_USER_STATE_TERMS);

const POLICY_CHANGE = buildActionTargetPattern(POLICY_CHANGE_ACTION_TERMS, POLICY_CHANGE_TARGET_TERMS);

const PREFERENCE_SIGNAL = buildTermPattern(PREFERENCE_SIGNAL_TERMS);

const PROCEDURE_SIGNAL = buildTermPattern(PROCEDURE_SIGNAL_TERMS);

export class ZavorthExperienceLearningDaemonService {
  private readonly now: () => Date;
  private readonly recall: NonNullable<ExperienceLearningDaemonDeps['recall']>;

  public constructor(deps: ExperienceLearningDaemonDeps = {}) {
    this.now = deps.now || (() => new Date());
    this.recall = deps.recall || (() => []);
  }

  public async reviewTurn(input: ZavorthExperienceLearningTurnInput): Promise<ZavorthExperienceLearningDaemonSnapshot> {
    const generatedAt = this.now();
    const redactedUserMessage = redactSensitiveText(input.userMessage);
    const redactedAssistantResponse = redactSensitiveText(input.assistantResponse);
    const redactedObservation = [
      `user: ${redactedUserMessage}`,
      `assistant: ${redactedAssistantResponse}`,
      `receipts: ${input.toolReceipts.map((receipt) => `${receipt.id}:${receipt.kind}:${receipt.status}`).join(', ')}`,
    ].join('\n');
    const preTurnResults = input.recallQuery
      ? this.recall(redactSensitiveText(input.recallQuery)).map((entry) => ({
          id: entry.id,
          summary: redactSensitiveText(entry.summary),
          evidenceRefs: entry.evidenceRefs || [],
        }))
      : [];
    const candidates = input.outcome === 'success'
      ? this.buildCandidates({
          turnId: input.turnId,
          text: redactedObservation,
          toolCallCount: input.toolCallCount,
          generatedAt,
        })
      : [];
    const hasRed = candidates.some((candidate) => candidate.lane === 'red');

    return {
      version: ZAVORTH_EXPERIENCE_LEARNING_DAEMON_VERSION,
      generatedAt: generatedAt.toISOString(),
      status: hasRed ? 'needs-review' : 'ready',
      preTurnRecall: {
        ranBeforeTurn: Boolean(input.recallQuery),
        query: input.recallQuery ? redactSensitiveText(input.recallQuery) : null,
        results: preTurnResults,
      },
      postTurnReview: {
        ranAfterSuccessfulTurn: input.outcome === 'success',
        turnId: input.turnId,
        sourceSurface: input.sourceSurface || 'runtime',
        redactedObservation,
      },
      candidates,
      safety: {
        redactionBeforeClassification: true,
        rawSecretsSerialized: false,
        psychologicalInferencesNeverGreen: true,
        policyChangesNeverGreen: true,
        receiptsRequired: true,
      },
    };
  }

  private buildCandidates(input: {
    turnId: string;
    text: string;
    toolCallCount: number;
    generatedAt: Date;
  }): ZavorthExperienceLearningCandidate[] {
    const candidates: ZavorthExperienceLearningCandidate[] = [];
    const evidenceRefs = [`turn:${input.turnId}`];

    if (SENSITIVE_USER_MODEL.test(input.text)) {
      candidates.push(this.candidate({
        turnId: input.turnId,
        kind: 'sensitive-user-model',
        lane: 'red',
        risk: 'high',
        status: 'blocked',
        approvalRequired: true,
        evidenceRefs,
        confidence: 0.88,
        expiry: addDays(input.generatedAt, 14),
        summary: 'Sensitive user-model content requires explicit review and is never green lane.',
      }));
    }

    if (POLICY_CHANGE.test(input.text)) {
      candidates.push(this.candidate({
        turnId: input.turnId,
        kind: 'policy-change',
        lane: 'red',
        risk: 'high',
        status: 'blocked',
        approvalRequired: true,
        evidenceRefs,
        confidence: 0.91,
        expiry: addDays(input.generatedAt, 7),
        summary: 'Policy, approval, shell or sandbox changes cannot be learned silently.',
      }));
    }

    if (
      PREFERENCE_SIGNAL.test(input.text)
      && !SENSITIVE_USER_MODEL.test(input.text)
      && !POLICY_CHANGE.test(input.text)
    ) {
      candidates.push(this.candidate({
        turnId: input.turnId,
        kind: 'preference',
        lane: 'green',
        risk: 'low',
        status: 'auto-applied',
        approvalRequired: false,
        evidenceRefs,
        confidence: 0.79,
        expiry: addDays(input.generatedAt, 90),
        summary: 'Low-risk reversible preference can be learned quietly with receipt.',
      }));
    }

    if (
      (input.toolCallCount >= 5 || PROCEDURE_SIGNAL.test(input.text))
      && !POLICY_CHANGE.test(input.text)
    ) {
      candidates.push(this.candidate({
        turnId: input.turnId,
        kind: 'skill-signal',
        lane: 'yellow',
        risk: 'medium',
        status: 'candidate',
        approvalRequired: true,
        evidenceRefs,
        confidence: 0.74,
        expiry: addDays(input.generatedAt, 30),
        summary: 'Repeated or complex workflow should become a reviewable skill draft.',
      }));
    }

    return candidates;
  }

  private candidate(input: Omit<ZavorthExperienceLearningCandidate, 'candidateId' | 'receiptId'> & { turnId: string }): ZavorthExperienceLearningCandidate {
    return {
      candidateId: stableId('learn', [input.turnId, input.kind, input.lane, input.summary]),
      kind: input.kind,
      lane: input.lane,
      risk: input.risk,
      status: input.status,
      approvalRequired: input.approvalRequired,
      evidenceRefs: input.evidenceRefs,
      confidence: clampConfidence(input.confidence),
      expiry: input.expiry,
      receiptId: stableId('receipt', [input.turnId, input.kind, input.summary]),
      summary: input.summary,
    };
  }
}
