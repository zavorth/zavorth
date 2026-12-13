import { createHash, randomUUID } from 'node:crypto';
import { decideRiskPolicy, type RiskPolicyCategoryId, type RiskPolicyPostureSource } from '../../security/RiskPolicyEngine.js';
import { getRiskPolicyPostureService } from '../../security/RiskPolicyPostureService.js';
import { RiskPolicyAuditLedger } from '../../security/RiskPolicyAuditLedger.js';
import { resolveChannelApprovalLocale } from '../../../i18n/localization/channelApprovalStrings.js';
import type { SupportedLocale } from '../../../i18n/localization/localeContracts.js';
import { ZavorthI18nService } from '../../../i18n/ZavorthI18nService.js';

export const VOICE_SENSITIVE_AUTHORIZATION_VERSION = 'voice-sensitive-authorization/v1' as const;

export type VoiceSensitiveAuthorizationChallenge = {
  version: typeof VOICE_SENSITIVE_AUTHORIZATION_VERSION;
  challengeId: string;
  actionDigest: string;
  category: RiskPolicyCategoryId;
  actionSummary: string;
  target: string;
  amount?: string | null;
  posture: string;
  locale: SupportedLocale;
  prompt: string;
  createdAt: string;
  expiresAt: string;
  status: 'pending' | 'accepted' | 'rejected' | 'expired';
};

export type VoiceSensitiveAuthorizationResult = {
  ok: boolean;
  status: 'prepared' | 'accepted' | 'rejected' | 'expired' | 'blocked' | 'ambiguous';
  summary: string;
  challenge: VoiceSensitiveAuthorizationChallenge | null;
  authorizationToken: string | null;
  reason: string;
};

export type VoiceSensitiveAuthorizationConsumption = {
  ok: boolean;
  reason: string;
  challengeId: string | null;
  category: RiskPolicyCategoryId | null;
};

export type VoiceConfirmationDecision = 'accepted' | 'rejected' | 'ambiguous';

export type VoiceConfirmationSemanticClassifier = (input: {
  confirmationText: string;
  challenge: VoiceSensitiveAuthorizationChallenge;
}) => VoiceConfirmationDecision;

export type VoiceConfirmationAsyncClassifier = (input: {
  confirmationText: string;
  challenge: VoiceSensitiveAuthorizationChallenge;
}) => Promise<VoiceConfirmationDecision>;

export type VoiceAuthorizationLlmPort = {
  chat(messages: Array<{ role: 'system' | 'user'; content: string }>): Promise<{ content: string }>;
};

type PendingChallenge = VoiceSensitiveAuthorizationChallenge & {
  audit: RiskPolicyAuditLedger | null;
};

const STRUCTURED_AFFIRMATIVE_TOKENS = new Set(['accept', 'accepted', 'approve', 'approved', 'confirm', 'confirmed', 'yes', 'ok', 'okay']);
const STRUCTURED_NEGATIVE_TOKENS = new Set(['reject', 'rejected', 'cancel', 'cancelled', 'canceled', 'deny', 'denied', 'no']);

function digestAction(input: { category: string; actionSummary: string; target: string; amount?: string | null }): string {
  return createHash('sha256').update(JSON.stringify({
    category: input.category,
    actionSummary: input.actionSummary,
    target: input.target,
    amount: input.amount || null,
  })).digest('hex');
}

function classifyStructuredToken(text: string): VoiceConfirmationDecision {
  const normalized = text.trim().toLowerCase();
  if (!normalized) return 'ambiguous';
  const singleToken = normalized.replace(/[.!?]+$/g, '');
  if (STRUCTURED_NEGATIVE_TOKENS.has(singleToken)) return 'rejected';
  if (STRUCTURED_AFFIRMATIVE_TOKENS.has(singleToken)) return 'accepted';
  return 'ambiguous';
}

export class VoiceSensitiveActionAuthorizationService {
  private readonly now: () => Date;
  private readonly ttlMs: number;
  private readonly postureSource: RiskPolicyPostureSource;
  private readonly audit: RiskPolicyAuditLedger | null;
  private readonly semanticClassifier?: VoiceConfirmationSemanticClassifier;
  private readonly asyncSemanticClassifier?: VoiceConfirmationAsyncClassifier;
  private readonly llmRuntime?: VoiceAuthorizationLlmPort;
  private readonly i18n: ZavorthI18nService;
  private readonly pending = new Map<string, PendingChallenge>();
  private readonly issuedTokens = new Map<string, { challengeId: string; actionDigest: string; category: RiskPolicyCategoryId; expiresAt: string }>();

  constructor(options: {
    now?: () => Date;
    ttlMs?: number;
    postureSource?: RiskPolicyPostureSource;
    audit?: RiskPolicyAuditLedger | null;
    semanticClassifier?: VoiceConfirmationSemanticClassifier;
    asyncSemanticClassifier?: VoiceConfirmationAsyncClassifier;
    llmRuntime?: VoiceAuthorizationLlmPort;
    i18n?: ZavorthI18nService;
  } = {}) {
    this.now = options.now || (() => new Date());
    this.ttlMs = Math.max(10_000, Math.min(options.ttlMs || 120_000, 15 * 60_000));
    this.postureSource = options.postureSource || getRiskPolicyPostureService();
    this.audit = options.audit === undefined ? new RiskPolicyAuditLedger() : options.audit;
    this.semanticClassifier = options.semanticClassifier;
    this.asyncSemanticClassifier = options.asyncSemanticClassifier;
    this.llmRuntime = options.llmRuntime;
    this.i18n = options.i18n || new ZavorthI18nService();
  }

  private localize(key: string, locale: SupportedLocale, fallback: string, vars?: Record<string, string | number>): string {
    return this.i18n.t(`execution.voiceAuthorization.${key}`, { locale, fallback, vars });
  }

  public prepare(input: {
    category: RiskPolicyCategoryId;
    actionSummary: string;
    target: string;
    amount?: string | null;
    actorId?: string | null;
    sourceSurface?: string | null;
    locale?: string | null;
  }): VoiceSensitiveAuthorizationResult {
    const actionSummary = String(input.actionSummary || '').trim();
    const target = String(input.target || '').trim();
    const locale = resolveChannelApprovalLocale(input.locale);
    if (!actionSummary || !target) {
      return {
        ok: false,
        status: 'blocked',
        summary: this.localize('missingDetails', locale, 'Sensitive voice authorization requires an action summary and target.'),
        challenge: null,
        authorizationToken: null,
        reason: 'missing_action_details',
      };
    }
    const digest = digestAction(input);
    const policy = decideRiskPolicy({
      category: input.category,
      domain: 'desktop',
      matchedRisks: [input.category],
      reason: 'Sensitive action voice authorization uses the unified risk policy.',
      mutationRequested: true,
      origin: 'operator',
      postureSource: this.postureSource,
    });
    if (policy.action === 'deny') {
      this.audit?.append({ eventType: 'voice.confirmation.rejected', category: input.category, posture: policy.posture, actorId: input.actorId, sourceSurface: input.sourceSurface, reason: policy.reason });
      return {
        ok: false,
        status: 'blocked',
        summary: this.localize('blockedByPolicy', locale, 'The current risk posture blocks this action.'),
        challenge: null,
        authorizationToken: null,
        reason: policy.reason,
      };
    }
    const now = this.now();
    const amountSuffix = input.amount ? `, amount ${input.amount}` : '';
    const prompt = this.localize(
      'prompt',
      locale,
      'I am ready to {actionSummary} for {target}{amountSuffix}. Do you want to authorize this exact action?',
      { actionSummary, target, amountSuffix },
    );
    const challenge: PendingChallenge = {
      version: VOICE_SENSITIVE_AUTHORIZATION_VERSION,
      challengeId: `voice-auth-${randomUUID()}`,
      actionDigest: digest,
      category: input.category,
      actionSummary,
      target,
      amount: input.amount || null,
      posture: policy.posture,
      locale,
      prompt,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + this.ttlMs).toISOString(),
      status: 'pending',
      audit: this.audit,
    };
    this.pending.set(challenge.challengeId, challenge);
    this.audit?.append({ eventType: 'voice.confirmation.prepared', category: input.category, posture: policy.posture, expiresAt: challenge.expiresAt, actorId: input.actorId, sourceSurface: input.sourceSurface, reason: actionSummary });
    return { ok: true, status: 'prepared', summary: challenge.prompt, challenge, authorizationToken: null, reason: 'pending_operator_confirmation' };
  }

  public confirm(input: {
    challengeId: string;
    confirmationText?: string;
    decision?: 'accept' | 'reject';
    actorId?: string | null;
    sourceSurface?: string | null;
  }): VoiceSensitiveAuthorizationResult {
    const challenge = this.pending.get(String(input.challengeId || '').trim());
    if (!challenge) return { ok: false, status: 'rejected', summary: 'Voice authorization challenge was not found.', challenge: null, authorizationToken: null, reason: 'challenge_not_found' };
    if (Date.parse(challenge.expiresAt) <= this.now().getTime()) {
      challenge.status = 'expired';
      this.pending.delete(challenge.challengeId);
      this.audit?.append({ eventType: 'voice.confirmation.rejected', category: challenge.category, posture: challenge.posture, actorId: input.actorId, sourceSurface: input.sourceSurface, reason: 'Challenge expired.' });
      return { ok: false, status: 'expired', summary: 'This voice authorization expired. Prepare the action again.', challenge, authorizationToken: null, reason: 'challenge_expired' };
    }
    const text = String(input.confirmationText || '').trim();
    const resolvedDecision: VoiceConfirmationDecision = input.decision === 'accept'
      ? 'accepted'
      : input.decision === 'reject'
        ? 'rejected'
        : this.semanticClassifier
          ? this.semanticClassifier({ confirmationText: text, challenge })
          : classifyStructuredToken(text);
    return this.applyDecision(challenge, resolvedDecision, input.actorId, input.sourceSurface);
  }

  public async confirmAsync(input: {
    challengeId: string;
    confirmationText?: string;
    decision?: 'accept' | 'reject';
    actorId?: string | null;
    sourceSurface?: string | null;
  }): Promise<VoiceSensitiveAuthorizationResult> {
    if (input.decision || (!this.asyncSemanticClassifier && !this.llmRuntime)) {
      return this.confirm(input);
    }
    const challenge = this.pending.get(String(input.challengeId || '').trim());
    if (!challenge) return { ok: false, status: 'rejected', summary: 'Voice authorization challenge was not found.', challenge: null, authorizationToken: null, reason: 'challenge_not_found' };
    if (Date.parse(challenge.expiresAt) <= this.now().getTime()) {
      challenge.status = 'expired';
      this.pending.delete(challenge.challengeId);
      this.audit?.append({ eventType: 'voice.confirmation.rejected', category: challenge.category, posture: challenge.posture, actorId: input.actorId, sourceSurface: input.sourceSurface, reason: 'Challenge expired.' });
      return { ok: false, status: 'expired', summary: 'This voice authorization expired. Prepare the action again.', challenge, authorizationToken: null, reason: 'challenge_expired' };
    }
    const text = String(input.confirmationText || '').trim();
    const structured = classifyStructuredToken(text);
    const resolvedDecision: VoiceConfirmationDecision = structured !== 'ambiguous'
      ? structured
      : this.asyncSemanticClassifier
        ? await this.asyncSemanticClassifier({ confirmationText: text, challenge })
        : await this.classifyViaLlm(text, challenge);
    return this.applyDecision(challenge, resolvedDecision, input.actorId, input.sourceSurface);
  }

  private async classifyViaLlm(
    confirmationText: string,
    challenge: PendingChallenge,
  ): Promise<VoiceConfirmationDecision> {
    if (!this.llmRuntime || !confirmationText) return 'ambiguous';
    try {
      const response = await this.llmRuntime.chat([
        {
          role: 'system',
          content: 'Classify operator voice confirmation for a sensitive action in any language. Reply with exactly one word: accepted, rejected, or ambiguous.',
        },
        {
          role: 'user',
          content: JSON.stringify({
            locale: challenge.locale,
            actionSummary: challenge.actionSummary,
            target: challenge.target,
            confirmationText,
          }),
        },
      ]);
      const normalized = String(response.content || '').trim().toLowerCase();
      if (normalized === 'accepted' || normalized === 'rejected') return normalized;
      return 'ambiguous';
    } catch {
      return 'ambiguous';
    }
  }

  private applyDecision(
    challenge: PendingChallenge,
    decision: VoiceConfirmationDecision,
    actorId?: string | null,
    sourceSurface?: string | null,
  ): VoiceSensitiveAuthorizationResult {
    if (decision === 'rejected') {
      challenge.status = 'rejected';
      this.pending.delete(challenge.challengeId);
      this.audit?.append({ eventType: 'voice.confirmation.rejected', category: challenge.category, posture: challenge.posture, actorId, sourceSurface, reason: 'Operator rejected the exact action.' });
      return { ok: false, status: 'rejected', summary: 'The action was not authorized.', challenge, authorizationToken: null, reason: 'operator_rejected' };
    }
    if (decision !== 'accepted') {
      return { ok: false, status: 'ambiguous', summary: 'I could not determine whether you authorized this exact action.', challenge, authorizationToken: null, reason: 'ambiguous_confirmation' };
    }
    challenge.status = 'accepted';
    this.pending.delete(challenge.challengeId);
    const authorizationToken = createHash('sha256').update(`${challenge.challengeId}:${challenge.actionDigest}:${this.now().toISOString()}`).digest('hex');
    this.issuedTokens.set(authorizationToken, {
      challengeId: challenge.challengeId,
      actionDigest: challenge.actionDigest,
      category: challenge.category,
      expiresAt: challenge.expiresAt,
    });
    this.audit?.append({ eventType: 'voice.confirmation.accepted', category: challenge.category, posture: challenge.posture, actorId, sourceSurface, reason: `Exact action authorized. digest=${challenge.actionDigest}` });
    return { ok: true, status: 'accepted', summary: 'The exact action was authorized. The executor may proceed with this authorization token.', challenge, authorizationToken, reason: 'operator_confirmed' };
  }

  /**
   * Consume the one-use token at the actual executor boundary. A token cannot
   * authorize another action: the executor must provide the same action digest.
   */
  public consumeAuthorization(input: {
    token: string;
    category: RiskPolicyCategoryId;
    actionSummary: string;
    target: string;
    amount?: string | null;
  }): VoiceSensitiveAuthorizationConsumption {
    const record = this.issuedTokens.get(String(input.token || '').trim());
    if (!record) return { ok: false, reason: 'authorization_token_not_found_or_already_consumed', challengeId: null, category: null };
    if (Date.parse(record.expiresAt) <= this.now().getTime()) {
      this.issuedTokens.delete(input.token);
      return { ok: false, reason: 'authorization_token_expired', challengeId: record.challengeId, category: record.category };
    }
    const digest = digestAction(input);
    if (record.category !== input.category || record.actionDigest !== digest) {
      return { ok: false, reason: 'authorization_token_scope_mismatch', challengeId: record.challengeId, category: record.category };
    }
    this.issuedTokens.delete(input.token);
    this.audit?.append({
      eventType: 'voice.confirmation.consumed',
      category: record.category,
      actorId: null,
      sourceSurface: 'executor',
      origin: 'operator',
      reason: `Exact authorization consumed for challenge ${record.challengeId}.`,
    });
    return { ok: true, reason: 'authorization_consumed', challengeId: record.challengeId, category: record.category };
  }

  public listPending(): VoiceSensitiveAuthorizationChallenge[] {
    return [...this.pending.values()].map(({ audit: _audit, ...challenge }) => challenge);
  }
}
