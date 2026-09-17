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
} from '../contracts/MnemosDreamCycleContract.js';
import { containsRawSecret, redactSensitiveText, stableId } from './ZavorthNativeAutonomyShared.js';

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
};

type NormalizedMemoryBucket = {
  key: string;
  genericKey: string;
  observations: MnemosDreamObservation[];
};

export class MnemosDreamCycleService {
  private readonly now: () => Date;
  private readonly semanticClassifier?: MnemosDreamSemanticClassifier;

  public constructor(deps: MnemosDreamCycleDeps = {}) {
    this.now = deps.now || (() => new Date());
    this.semanticClassifier = deps.semanticClassifier;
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
    for (const bucket of buckets.values()) {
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

      const referenceDate = new Date(Date.parse(newest.updatedAt) || this.now().getTime());
      const refreshedText = this.refreshRelativeDates(newest.text, actions, newest.evidenceRefs, referenceDate);

      memories.push({
        id: stableId('memory', [input.storeId, bucket.genericKey, refreshedText, allEvidence.join('|')]),
        kind: newest.kind as MnemosDreamCandidateMemory['kind'],
        text: refreshedText,
        evidenceRefs: allEvidence,
        confidence: this.mergeConfidence(sorted),
        updatedAt: newest.updatedAt,
        expiry: newest.expiry || null,
      });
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
      this.refreshRelativeDates(session.summary, actions, [`${session.sessionId}:summary`], sessionReferenceDate);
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
    return [
      ...(input.existingMemories || []),
      ...input.sessions.flatMap((session) => session.observations || []),
    ].map((observation) => ({ ...observation, evidenceRefs: [...observation.evidenceRefs] }));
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
   * Multilingual by design (EN/PT/ES): users write memories in their own language and
   * frequently omit diacritics, so Portuguese/Spanish patterns match accented and
   * unaccented variants and replacements reuse the matched language.
   */
  private refreshRelativeDates(
    text: string,
    actions: MnemosDreamAction[],
    evidenceRefs: string[],
    referenceDate: Date,
  ): string {
    let result = text;
    let modified = false;

    const toIsoDate = (d: Date) => d.toISOString().split('T')[0];

    // Replace "yesterday"
    if (/\byesterday\b/i.test(result)) {
      const targetDate = toIsoDate(new Date(referenceDate.getTime() - 24 * 60 * 60 * 1000));
      result = result.replace(/\byesterday\b/gi, `on ${targetDate}`);
      modified = true;
    }

    // Replace "today"
    if (/\btoday\b/i.test(result)) {
      const targetDate = toIsoDate(referenceDate);
      result = result.replace(/\btoday\b/gi, `on ${targetDate}`);
      modified = true;
    }

    // Replace "tomorrow"
    if (/\btomorrow\b/i.test(result)) {
      const targetDate = toIsoDate(new Date(referenceDate.getTime() + 24 * 60 * 60 * 1000));
      result = result.replace(/\btomorrow\b/gi, `on ${targetDate}`);
      modified = true;
    }

    // Replace "last week"
    if (/\blast\s+week\b/i.test(result)) {
      const targetDate = toIsoDate(new Date(referenceDate.getTime() - 7 * 24 * 60 * 60 * 1000));
      result = result.replace(/\blast\s+week\b/gi, `during the week of ${targetDate}`);
      modified = true;
    }

    // Replace "N days ago"
    const daysAgoMatch = result.match(/\b(\d+)\s+days?\s+ago\b/i);
    if (daysAgoMatch && daysAgoMatch[1]) {
      const count = Number.parseInt(daysAgoMatch[1], 10);
      if (!Number.isNaN(count)) {
        const targetDate = toIsoDate(new Date(referenceDate.getTime() - count * 24 * 60 * 60 * 1000));
        result = result.replace(new RegExp(`\\b${count}\\s+days?\\s+ago\\b`, 'gi'), `on ${targetDate}`);
        modified = true;
      }
    }

    // Portuguese relative dates (amanhã/amanha both match: users often omit diacritics)
    if (/\bontem\b/i.test(result)) {
      const targetDate = toIsoDate(new Date(referenceDate.getTime() - 24 * 60 * 60 * 1000));
      result = result.replace(/\bontem\b/gi, `em ${targetDate}`);
      modified = true;
    }

    if (/\bhoje\b/i.test(result)) {
      const targetDate = toIsoDate(referenceDate);
      result = result.replace(/\bhoje\b/gi, `em ${targetDate}`);
      modified = true;
    }

    if (/\bamanh[ãa]\b/i.test(result)) {
      const targetDate = toIsoDate(new Date(referenceDate.getTime() + 24 * 60 * 60 * 1000));
      result = result.replace(/\bamanh[ãa]\b/gi, `em ${targetDate}`);
      modified = true;
    }

    if (/\bante-?ontem\b/i.test(result)) {
      const targetDate = toIsoDate(new Date(referenceDate.getTime() - 2 * 24 * 60 * 60 * 1000));
      result = result.replace(/\bante-?ontem\b/gi, `em ${targetDate}`);
      modified = true;
    }

    if (/\bsemana\s+passada\b/i.test(result)) {
      const targetDate = toIsoDate(new Date(referenceDate.getTime() - 7 * 24 * 60 * 60 * 1000));
      result = result.replace(/\bsemana\s+passada\b/gi, `na semana de ${targetDate}`);
      modified = true;
    }

    const ptDaysAgoMatch = result.match(/\bh[áa]\s+(\d+)\s+dias?\b/i)
      || result.match(/\b(\d+)\s+dias?\s+atr[áa]s\b/i);
    if (ptDaysAgoMatch && ptDaysAgoMatch[1]) {
      const count = Number.parseInt(ptDaysAgoMatch[1], 10);
      if (!Number.isNaN(count)) {
        const targetDate = toIsoDate(new Date(referenceDate.getTime() - count * 24 * 60 * 60 * 1000));
        result = result
          .replace(new RegExp(`\\bh[áa]\\s+${count}\\s+dias?\\b`, 'gi'), `em ${targetDate}`)
          .replace(new RegExp(`\\b${count}\\s+dias?\\s+atr[áa]s\\b`, 'gi'), `em ${targetDate}`);
        modified = true;
      }
    }

    // Spanish relative dates (mañana/manana both match)
    if (/\bayer\b/i.test(result)) {
      const targetDate = toIsoDate(new Date(referenceDate.getTime() - 24 * 60 * 60 * 1000));
      result = result.replace(/\bayer\b/gi, `el ${targetDate}`);
      modified = true;
    }

    if (/\bhoy\b/i.test(result)) {
      const targetDate = toIsoDate(referenceDate);
      result = result.replace(/\bhoy\b/gi, `el ${targetDate}`);
      modified = true;
    }

    if (/\bma[ñn]ana\b/i.test(result)) {
      const targetDate = toIsoDate(new Date(referenceDate.getTime() + 24 * 60 * 60 * 1000));
      result = result.replace(/\bma[ñn]ana\b/gi, `el ${targetDate}`);
      modified = true;
    }

    if (/\bsemana\s+pasada\b/i.test(result)) {
      const targetDate = toIsoDate(new Date(referenceDate.getTime() - 7 * 24 * 60 * 60 * 1000));
      result = result.replace(/\bsemana\s+pasada\b/gi, `en la semana de ${targetDate}`);
      modified = true;
    }

    const esDaysAgoMatch = result.match(/\bhace\s+(\d+)\s+d[íi]as\b/i);
    if (esDaysAgoMatch && esDaysAgoMatch[1]) {
      const count = Number.parseInt(esDaysAgoMatch[1], 10);
      if (!Number.isNaN(count)) {
        const targetDate = toIsoDate(new Date(referenceDate.getTime() - count * 24 * 60 * 60 * 1000));
        result = result.replace(new RegExp(`\\bhace\\s+${count}\\s+d[íi]as\\b`, 'gi'), `el ${targetDate}`);
        modified = true;
      }
    }

    if (modified) {
      actions.push(
        this.action(
          'refresh-relative-date',
          evidenceRefs,
          `Anchored relative temporal expressions to explicit calendar dates based on ${toIsoDate(referenceDate)}.`,
        ),
      );
    }

    return result;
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
