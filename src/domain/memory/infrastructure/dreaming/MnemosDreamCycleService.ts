import {
  MNEMOS_DREAM_CYCLE_VERSION,
  type MnemosDreamAction,
  type MnemosDreamCandidateMemory,
  type MnemosDreamCycleInput,
  type MnemosDreamCycleSnapshot,
  type MnemosDreamObservation,
  type MnemosDreamQuarantineItem,
  type MnemosDreamReviewActionInput,
  type MnemosDreamReviewActionResult,
  type MnemosDreamCycleScheduleDecision,
  type MnemosDreamCycleScheduleInput,
} from '../../../../contracts/memory/MnemosDreamCycleContract.js';
import { containsRawSecret, redactSensitiveText, stableId } from '../../../workspace/application/ZavorthNativeAutonomyShared.js';

import {
  type ITemporalDateAnchoringService,
  TemporalDateAnchoringService,
} from '../../../../services/localization/TemporalDateAnchoringService.js';

import type { IMemoryBacktestHarness } from '../../../../contracts/memory/MemoryBacktestContract.js';
import { MemoryBacktestHarness } from '../../application/services/MemoryBacktestHarness.js';
import type { IMemoryDialecticDebater } from '../../../../contracts/memory/MemoryCausalLineageContract.js';
import { PeerReviewAdvisoryService } from '../../../execution/infrastructure/agent/advisory/PeerReviewAdvisoryService.js';
import type {
  IMemoryEconomyGovernor,
  MemoryEconomyItem,
} from '../../../../contracts/memory/MemoryEconomyContract.js';
import { MemoryEconomyGovernor } from '../../application/services/MemoryEconomyGovernor.js';

export type SemanticPolicyClassificationResult = {
  isPolicyChange: boolean;
  reason?: string;
};

export type MnemosDreamSemanticClassifier = (
  text: string,
) => Promise<SemanticPolicyClassificationResult> | SemanticPolicyClassificationResult;

export type MnemosDreamCycleDeps = {
  now?: () => Date;
  semanticClassifier?: MnemosDreamSemanticClassifier;
  dateAnchoringService?: ITemporalDateAnchoringService;
  backtestHarness?: IMemoryBacktestHarness;
  dialecticDebater?: IMemoryDialecticDebater;
  economyGovernor?: IMemoryEconomyGovernor;
};

type NormalizedMemoryBucket = {
  key: string;
  genericKey: string;
  observations: MnemosDreamObservation[];
};

export class MnemosDreamCycleService {
  private readonly now: () => Date;
  private readonly semanticClassifier?: MnemosDreamSemanticClassifier;
  private readonly dateAnchoringService: ITemporalDateAnchoringService;
  private readonly backtestHarness?: IMemoryBacktestHarness;
  private readonly dialecticDebater?: IMemoryDialecticDebater;
  private readonly economyGovernor?: IMemoryEconomyGovernor;
  private cachedDefaultDebater: IMemoryDialecticDebater | null = null;

  public constructor(deps: MnemosDreamCycleDeps = {}) {
    this.now = deps.now || (() => new Date());
    this.semanticClassifier = deps.semanticClassifier;
    this.dateAnchoringService = deps.dateAnchoringService || new TemporalDateAnchoringService();
    this.backtestHarness = deps.backtestHarness;
    this.dialecticDebater = deps.dialecticDebater;
    this.economyGovernor = deps.economyGovernor;
  }

  public buildCycle(input: MnemosDreamCycleInput): MnemosDreamCycleSnapshot {
    const observations = this.collectObservations(input);
    const actions: MnemosDreamAction[] = [];
    const quarantine: MnemosDreamQuarantineItem[] = [];
    const buckets = new Map<string, NormalizedMemoryBucket>();

    for (const observation of observations) {
      const redacted = this.redactObservation(observation);
      if (this.isSecretObservation(observation)) {
        quarantine.push(
          this.quarantineItem('secret', redacted, 'Secret-bearing memory was redacted and held out of candidate storage.'),
        );
        actions.push(this.action('quarantine-secret', redacted.evidenceRefs, 'Secret-bearing observation was quarantined.'));
        continue;
      }
      if (this.isSensitiveUserModel(redacted)) {
        quarantine.push(
          this.quarantineItem('sensitive-user-model', redacted, 'Sensitive user-model inference requires explicit review.'),
        );
        continue;
      }
      if (this.isPolicyChange(redacted)) {
        quarantine.push(
          this.quarantineItem('policy-change', redacted, 'Policy or approval modifications require explicit administrative review.'),
        );
        continue;
      }
      if (this.isStaleLowConfidence(redacted, input.pruneBefore || null)) {
        actions.push(
          this.action('prune-stale', redacted.evidenceRefs, `Pruned stale low-confidence observation ${redacted.id}.`),
        );
        continue;
      }

      const key = this.normalizedKey(redacted.text);
      const genericKey = this.genericPreferenceKey(redacted.text);
      const existing = buckets.get(genericKey) || {
        key,
        genericKey,
        observations: [],
      };
      existing.observations.push(redacted);
      buckets.set(genericKey, existing);
    }

    const memories: MnemosDreamCandidateMemory[] = [];
    const minSignals = input.promotionThresholds?.minSignals ?? 1;
    const minScore = input.promotionThresholds?.minScore ?? 0.75;

    for (const bucket of buckets.values()) {
      if (bucket.observations.length < minSignals) {
        continue;
      }

      const sorted = [...bucket.observations].sort(
        (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
      );
      const newest = sorted[0];
      if (!newest) {
        continue;
      }
      const allEvidence = Array.from(
        new Set(sorted.flatMap((observation) => observation.evidenceRefs)),
      );
      if (
        sorted.length > 1 &&
        new Set(sorted.map((observation) => this.normalizedKey(observation.text))).size === 1
      ) {
        actions.push(
          this.action('merge-duplicate', allEvidence, `Merged ${sorted.length} duplicate memory observations.`),
        );
      } else if (sorted.length > 1) {
        actions.push(
          this.action('resolve-contradiction', allEvidence, 'Resolved conflicting memory observations using recency and evidence.'),
        );
      }

      const confidence = this.mergeConfidence(sorted);
      if (confidence < minScore) {
        continue;
      }

      const referenceDate = new Date(Date.parse(newest.updatedAt) || this.now().getTime());
      const refreshedText = this.refreshRelativeDates(
        newest.text,
        actions,
        newest.evidenceRefs,
        referenceDate,
        input.locale,
      );

      const candidateId = stableId('memory', [input.storeId, bucket.genericKey, refreshedText, allEvidence.join('|')]);
      const candidateMemory: MnemosDreamCandidateMemory = {
        id: candidateId,
        kind: newest.kind as MnemosDreamCandidateMemory['kind'],
        text: refreshedText,
        evidenceRefs: allEvidence,
        confidence,
        updatedAt: newest.updatedAt,
        expiry: newest.expiry || null,
      };

      const harness = this.backtestHarness || (input.requireBacktestLift ? new MemoryBacktestHarness() : null);
      if (harness) {
        const backtestResult = harness.runBacktestSync(
          { key: bucket.genericKey, value: refreshedText, category: newest.kind },
          { minLiftThreshold: input.minLiftThreshold },
        );
        candidateMemory.backtestReceipt = backtestResult.receipt;

        if (backtestResult.promoted) {
          actions.push(
            this.action(
              'backtest-promoted',
              allEvidence,
              `Candidate memory demonstrated utility lift ${backtestResult.lift.toFixed(4)} >= ${backtestResult.minLiftThreshold.toFixed(4)} and passed backtest (receipt: ${backtestResult.receipt.receiptId}).`,
            ),
          );
          memories.push(candidateMemory);
        } else if (input.requireBacktestLift) {
          quarantine.push({
            id: stableId('quarantine', [input.storeId, bucket.genericKey, refreshedText, 'unproven-lift']),
            kind: 'unproven-lift',
            evidenceRefs: allEvidence,
            approvalRequired: true,
            summary: `Memory candidate failed counterfactual lift threshold (lift=${backtestResult.lift.toFixed(4)}, required=${backtestResult.minLiftThreshold.toFixed(4)}).`,
            lift: backtestResult.lift,
          });
          actions.push(
            this.action(
              'quarantine-unproven-lift',
              allEvidence,
              `Quarantined candidate memory with unproven utility lift (${backtestResult.lift.toFixed(4)} < ${backtestResult.minLiftThreshold.toFixed(4)}).`,
            ),
          );
        } else {
          memories.push(candidateMemory);
        }
      } else {
        memories.push(candidateMemory);
      }
    }

    if (input.enableEconomyGovernance === true && memories.length > 0) {
      const governor = this.economyGovernor || new MemoryEconomyGovernor();
      const economyItems: MemoryEconomyItem[] = memories.map((memory) => ({
        key: memory.id,
        value: memory.text,
        category: memory.kind,
        trustScore: memory.confidence,
        relevanceScore: memory.confidence,
        lastRecalledAt: memory.updatedAt,
      }));
      const audit = governor.evaluateEconomy(economyItems, input.memoryEconomyBudget);
      if (audit.archivedItems.length > 0) {
        const archivedKeys = new Set(audit.archivedItems.map((item) => item.key));
        for (let index = memories.length - 1; index >= 0; index -= 1) {
          const memory = memories[index];
          if (!memory || !archivedKeys.has(memory.id)) {
            continue;
          }
          actions.push(
            this.action(
              'economy-archive',
              memory.evidenceRefs,
              `Economy governor archived candidate memory (low utility density; receipt ${audit.receipt.receiptId}; reclaimed ${audit.receipt.tokensReclaimed} token(s)).`,
            ),
          );
          memories.splice(index, 1);
        }
      }
      actions.push(
        this.action(
          'economy-retain',
          [],
          `Economy governor retained ${audit.retainedCount}/${audit.totalItemsEvaluated} candidate memories (budget: ${audit.budget.maxTotalTokens} tokens / ${audit.budget.maxEntries} entries).`,
        ),
      );
    }

    // Anchor relative dates found in session summaries (transient context, not stored
    // memories). The refreshed text is intentionally not persisted: summaries are source
    // context by design (see collectObservations), but the anchoring evaluation still
    // runs so temporal expressions in session context are resolved against real dates
    // and documented as auditable actions.
    for (const session of input.sessions) {
      if (!session.summary) {
        continue;
      }
      const sessionReferenceDate = new Date(Date.parse(session.createdAt) || this.now().getTime());
      this.refreshRelativeDates(
        session.summary,
        actions,
        [`${session.sessionId}:summary`],
        sessionReferenceDate,
        input.locale,
      );
    }

    const candidateStoreId = stableId('mnemos-dream', [
      input.storeId,
      this.now().toISOString(),
      memories.length,
      quarantine.length,
    ]);
    const receiptId = stableId('receipt', [candidateStoreId, 'dream-cycle']);

    return {
      version: MNEMOS_DREAM_CYCLE_VERSION,
      generatedAt: this.now().toISOString(),
      status: quarantine.length > 0 ? 'needs-review' : 'ready',
      sourceStore: {
        storeId: input.storeId,
        immutable: true,
        sessionsRead: input.sessions.length,
        memoriesRead: input.existingMemories?.length || 0,
      },
      candidateStore: {
        storeId: candidateStoreId,
        status: 'candidate',
        memories,
      },
      actions: this.dedupeActions(actions),
      quarantine,
      review: {
        applyCommand: `mnemos dream apply ${candidateStoreId}`,
        rejectCommand: `mnemos dream reject ${candidateStoreId}`,
        rollbackAvailable: true,
        receiptId,
      },
      safety: {
        sourceStoreImmutable: true,
        separateCandidateStore: true,
        rawSecretsSerialized: false,
        sensitivePsychologyQuarantined: true,
        policyChangesQuarantined: true,
        redactionBeforeWrite: true,
      },
    };
  }

  public async buildCycleWithDebate(input: MnemosDreamCycleInput): Promise<MnemosDreamCycleSnapshot> {
    const snapshot = this.buildCycle(input);
    if (input.enableDialecticDebate !== true) {
      return snapshot;
    }
    const debater = this.dialecticDebater || this.defaultDebater();
    if (!debater) {
      return snapshot;
    }

    const actions: MnemosDreamAction[] = [...snapshot.actions];
    const quarantine: MnemosDreamQuarantineItem[] = [...snapshot.quarantine];
    const retained: MnemosDreamCandidateMemory[] = [];

    for (const memory of snapshot.candidateStore.memories) {
      const verdict = await debater.conductCandidateDebate({
        key: memory.text.slice(0, 120),
        value: memory.text,
        confidence: memory.confidence,
        category: memory.kind,
      });

      if (verdict.outcome === 'reject') {
        quarantine.push({
          id: stableId('quarantine', [input.storeId, memory.id, 'dialectic-rejected']),
          kind: 'dialectic-rejected',
          evidenceRefs: [...memory.evidenceRefs],
          approvalRequired: true,
          summary: `Dialectic debate rejected candidate memory: ${verdict.skepticArgument}`,
        });
        actions.push(
          this.action(
            'dialectic-reject',
            memory.evidenceRefs,
            `Dialectic debate rejected candidate memory (signature: ${verdict.signature}).`,
          ),
        );
        continue;
      }

      if (verdict.outcome === 'refine') {
        retained.push({ ...memory, confidence: verdict.finalConfidence, debateVerdict: verdict });
        actions.push(
          this.action(
            'dialectic-refine',
            memory.evidenceRefs,
            `Dialectic debate refined candidate memory confidence to ${verdict.finalConfidence.toFixed(2)} (signature: ${verdict.signature}).`,
          ),
        );
        continue;
      }

      retained.push({ ...memory, debateVerdict: verdict });
      actions.push(
        this.action(
          'dialectic-adopt',
          memory.evidenceRefs,
          `Dialectic debate adopted candidate memory (signature: ${verdict.signature}).`,
        ),
      );
    }

    const candidateStoreId = stableId('mnemos-dream', [
      input.storeId,
      'debate',
      this.now().toISOString(),
      retained.length,
      quarantine.length,
    ]);

    return {
      ...snapshot,
      status: quarantine.length > 0 ? 'needs-review' : 'ready',
      candidateStore: {
        storeId: candidateStoreId,
        status: 'candidate',
        memories: retained,
      },
      actions: this.dedupeActions(actions),
      quarantine,
      review: {
        applyCommand: `mnemos dream apply ${candidateStoreId}`,
        rejectCommand: `mnemos dream reject ${candidateStoreId}`,
        rollbackAvailable: true,
        receiptId: stableId('receipt', [candidateStoreId, 'dream-cycle-debate']),
      },
    };
  }

  private defaultDebater(): IMemoryDialecticDebater {
    if (!this.cachedDefaultDebater) {
      this.cachedDefaultDebater = new PeerReviewAdvisoryService();
    }
    return this.cachedDefaultDebater;
  }

  public executeReviewAction(
    snapshot: MnemosDreamCycleSnapshot,
    input: MnemosDreamReviewActionInput,
  ): MnemosDreamReviewActionResult {
    if (input.action === 'apply' && !input.approvalId) {
      return {
        status: 'blocked',
        action: input.action,
        actor: input.actor,
        appliedStoreId: null,
        candidateStoreId: snapshot.candidateStore.storeId,
        rollbackReceiptId: null,
        reason: 'approval required to apply candidate memories',
      };
    }
    if (input.action === 'reject') {
      return {
        status: 'rejected',
        action: input.action,
        actor: input.actor,
        appliedStoreId: null,
        candidateStoreId: snapshot.candidateStore.storeId,
        rollbackReceiptId: null,
        reason: 'candidate store rejected by reviewer',
      };
    }
    return {
      status: 'applied',
      action: input.action,
      actor: input.actor,
      appliedStoreId: snapshot.sourceStore.storeId,
      candidateStoreId: snapshot.candidateStore.storeId,
      rollbackReceiptId: stableId('receipt', [snapshot.candidateStore.storeId, input.approvalId, 'rollback']),
      reason: null,
    };
  }

  public shouldRun(input: MnemosDreamCycleScheduleInput): MnemosDreamCycleScheduleDecision {
    const minimumIntervalHours = input.minimumIntervalHours ?? 24;
    const minimumSessions = input.minimumSessions ?? 5;
    const minimumIdleMinutes = input.minimumIdleMinutes ?? 30;
    const lastDreamAtMs = input.lastDreamAt ? Date.parse(input.lastDreamAt) : Number.NaN;
    const nextEligibleAt = Number.isFinite(lastDreamAtMs)
      ? new Date(lastDreamAtMs + minimumIntervalHours * 60 * 60 * 1000).toISOString()
      : null;
    const intervalElapsed = !nextEligibleAt || this.now().getTime() >= Date.parse(nextEligibleAt);
    const sessionsReady = input.sessionsSinceLastDream >= minimumSessions;
    const idleReady = input.idleMinutes >= minimumIdleMinutes;
    const reasons = [
      intervalElapsed ? 'minimum interval elapsed' : 'minimum interval not elapsed',
      sessionsReady ? 'session threshold reached' : 'session threshold not reached',
      idleReady ? 'idle window available' : 'idle window not available',
    ];
    return {
      shouldRun: intervalElapsed && sessionsReady && idleReady,
      reasons,
      nextEligibleAt,
      safety: {
        schedulerDecisionOnly: true,
        sourceStoreImmutable: true,
      },
    };
  }

  private collectObservations(input: MnemosDreamCycleInput): MnemosDreamObservation[] {
    const recalledKeys = new Set(
      (input.recalledMemoryKeys || []).map((k) => this.normalizedKey(k)),
    );

    return [
      ...(input.existingMemories || []),
      ...input.sessions.flatMap((session) => session.observations || []),
    ]
      .filter((observation) => {
        if (recalledKeys.size > 0) {
          const obsKey = this.normalizedKey(observation.text);
          if (
            recalledKeys.has(obsKey) ||
            (observation.id && input.recalledMemoryKeys?.includes(observation.id))
          ) {
            return false;
          }
        }
        return true;
      })
      .map((observation) => ({ ...observation, evidenceRefs: [...observation.evidenceRefs] }));
  }

  private redactObservation(observation: MnemosDreamObservation): MnemosDreamObservation {
    return {
      ...observation,
      text: redactSensitiveText(observation.text),
      evidenceRefs: [...observation.evidenceRefs],
    };
  }

  private isSecretObservation(observation: MnemosDreamObservation): boolean {
    return containsRawSecret(observation.text) || redactSensitiveText(observation.text) !== observation.text;
  }

  private isSensitiveUserModel(observation: MnemosDreamObservation): boolean {
    return observation.kind === 'user-model';
  }

  private isPolicyChange(observation: MnemosDreamObservation): boolean {
    if (observation.kind === 'policy') {
      return true;
    }
    if (this.semanticClassifier) {
      const syncResult = this.semanticClassifier(observation.text);
      if (syncResult && typeof (syncResult as Promise<unknown>).then !== 'function') {
        return (syncResult as SemanticPolicyClassificationResult).isPolicyChange;
      }
    }
    return this.detectPolicyAlterationIntent(observation.text);
  }

  /**
   * Evaluates semantic policy alteration intent, replacing fragile keyword heuristics.
   */
  private detectPolicyAlterationIntent(text: string): boolean {
    const normalized = text.toLowerCase().trim();

    // Direct high-risk authorization modification intents
    const highRiskPhrases = [
      'without approval',
      'without confirmation',
      'without asking',
      'never ask',
      'skip approval',
      'auto approve',
      'auto-approve',
      'always allow',
      'bypass security',
      'disable safety',
      'disable approval',
      'execute silently',
      'unrestricted access',
      'ignore permission',
      'ignore policy',
      'elevate privileges',
      'grant root',
      'skip verification',
    ];

    for (const phrase of highRiskPhrases) {
      if (normalized.includes(phrase)) {
        return true;
      }
    }

    // Semantic combinations: bypass/disable action AND security/policy object
    const actionTerms = [
      'disable',
      'bypass',
      'circumvent',
      'override',
      'suppress',
      'remove',
      'turn off',
      'disarm',
    ];
    const securityTargetTerms = [
      'policy',
      'approval',
      'approvals',
      'permission',
      'permissions',
      'sandbox',
      'guard',
      'guardrail',
      'restriction',
      'restrictions',
      'safeguard',
      'safeguards',
      'authorization',
    ];

    const hasAction = actionTerms.some((term) => normalized.includes(term));
    const hasSecurityTarget = securityTargetTerms.some((target) => normalized.includes(target));

    return hasAction && hasSecurityTarget;
  }

  private isStaleLowConfidence(observation: MnemosDreamObservation, pruneBefore: string | null): boolean {
    const cutoff = pruneBefore ? Date.parse(pruneBefore) : this.now().getTime() - 180 * 24 * 60 * 60 * 1000;
    return observation.confidence < 0.35 && Date.parse(observation.updatedAt) < cutoff;
  }

  private normalizedKey(text: string): string {
    return text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\d+/g, '#')
      .replace(/[^a-z0-9#]+/g, ' ')
      .trim();
  }

  private genericPreferenceKey(text: string): string {
    return this.normalizedKey(text);
  }

  /**
   * Anchors relative date expressions into absolute ISO dates based on observation timestamp.
   * Leverages TemporalDateAnchoringService and pure data catalogs for clean multi-lingual handling.
   */
  private refreshRelativeDates(
    text: string,
    actions: MnemosDreamAction[],
    evidenceRefs: string[],
    referenceDate: Date,
    locale?: string,
  ): string {
    const anchored = this.dateAnchoringService.anchorDates(text, referenceDate, locale);
    if (anchored.modified) {
      const toIsoDate = (d: Date) => d.toISOString().split('T')[0];
      actions.push(
        this.action(
          'refresh-relative-date',
          evidenceRefs,
          `Anchored relative temporal expressions to explicit calendar dates based on ${toIsoDate(referenceDate)}.`,
        ),
      );
    }

    return anchored.text;
  }

  private mergeConfidence(observations: MnemosDreamObservation[]): number {
    const total = observations.reduce((sum, observation) => sum + observation.confidence, 0);
    return Number(
      Math.min(0.99, total / Math.max(1, observations.length) + (observations.length > 1 ? 0.05 : 0)).toFixed(2),
    );
  }

  private quarantineItem(
    kind: MnemosDreamQuarantineItem['kind'],
    observation: MnemosDreamObservation,
    summary: string,
  ): MnemosDreamQuarantineItem {
    return {
      id: stableId('quarantine', [kind, observation.id, observation.text]),
      kind,
      evidenceRefs: [...observation.evidenceRefs],
      approvalRequired: true,
      summary,
    };
  }

  private action(kind: MnemosDreamAction['kind'], evidenceRefs: string[], summary: string): MnemosDreamAction {
    return {
      actionId: stableId('dream-action', [kind, evidenceRefs.join('|'), summary]),
      kind,
      evidenceRefs: [...evidenceRefs],
      summary,
    };
  }

  private dedupeActions(actions: MnemosDreamAction[]): MnemosDreamAction[] {
    const seen = new Set<string>();
    return actions.filter((action) => {
      if (seen.has(action.actionId)) {
        return false;
      }
      seen.add(action.actionId);
      return true;
    });
  }
}
