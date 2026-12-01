import type { GroupRoutingPolicy } from './protocol.js';

export type MessageRoutingPolicy = GroupRoutingPolicy;
export type MessageRoutingStrategy = 'everyone' | 'lead' | 'mention' | 'content' | 'leader';
export type MessageRouterErrorCode =
  | 'invalid_policy'
  | 'invalid_candidates'
  | 'no_leader'
  | 'no_recipients'
  | 'evaluation_failed';

export interface MessageRouteCandidate {
  readonly sessionId: string;
  readonly agentId?: string;
  readonly name?: string;
  readonly role?: string;
}

export interface MessageContentEvaluation {
  readonly candidate: MessageRouteCandidate;
  readonly score: number;
  readonly matchedTerms: readonly string[];
  readonly rationale?: string;
}

export interface MessageContentEvaluationInput {
  readonly message: string;
  readonly candidates: readonly MessageRouteCandidate[];
}

/** A replaceable content-scoring boundary; implementations may be local or remote. */
export interface MessageContentEvaluator {
  evaluate(
    input: MessageContentEvaluationInput,
  ): readonly MessageContentEvaluation[] | Promise<readonly MessageContentEvaluation[]>;
}

export interface MessageRouteInput {
  readonly roomId: string;
  readonly policy: MessageRoutingPolicy;
  readonly message: string;
  readonly candidates: readonly MessageRouteCandidate[];
  readonly leaderSessionId: string | null;
}

export interface MessageRoutingDecision {
  readonly policy: MessageRoutingPolicy;
  readonly recipientSessionIds: readonly string[];
  readonly mentionedSessionIds: readonly string[];
  readonly leaderSessionId: string | null;
  readonly strategy: MessageRoutingStrategy;
  readonly reason: string;
  readonly evaluations: readonly MessageContentEvaluation[];
}

export class MessageRouterError extends Error {
  readonly code: MessageRouterErrorCode;

  constructor(code: MessageRouterErrorCode, message: string) {
    super(message);
    this.name = 'MessageRouterError';
    this.code = code;
  }
}

const MIN_CONTENT_SCORE = 0.5;
const MIN_CONTENT_SCORE_MARGIN = 0.1;

/** Routes room messages without performing delivery or granting candidate eligibility. */
export class MessageRouter {
  readonly #evaluator: MessageContentEvaluator;

  constructor(evaluator: MessageContentEvaluator) {
    this.#evaluator = evaluator;
  }

  async route(input: MessageRouteInput): Promise<MessageRoutingDecision> {
    const candidates = normalizeCandidates(input.candidates);
    assertRoutingPolicy(input.policy);
    if (candidates.length === 0) throw noRecipients(input.roomId);

    const leaderSessionId = normalizeLeader(input.leaderSessionId, candidates);
    if (input.policy === 'everyone') return routeEveryone(input, candidates, leaderSessionId);
    if (input.policy === 'lead') return routeLead(input, candidates, leaderSessionId);
    return this.#routeAuto(input, candidates, leaderSessionId);
  }

  async #routeAuto(
    input: MessageRouteInput,
    candidates: readonly MessageRouteCandidate[],
    leaderSessionId: string | null,
  ): Promise<MessageRoutingDecision> {
    const mentioned = findMessageMentions(input.message, candidates);
    if (mentioned.length > 0) return mentionDecision(input, mentioned, leaderSessionId);

    const evaluations = await this.#evaluate(input, candidates);
    const best = uniqueBestEvaluation(evaluations);
    if (best) return contentDecision(input, best, evaluations, leaderSessionId);
    return autoFallback(input, candidates, evaluations, leaderSessionId);
  }

  async #evaluate(
    input: MessageRouteInput,
    candidates: readonly MessageRouteCandidate[],
  ): Promise<readonly MessageContentEvaluation[]> {
    try {
      const evaluations = await this.#evaluator.evaluate({ message: input.message, candidates });
      return normalizeEvaluations(evaluations, candidates);
    } catch (error: unknown) {
      if (error instanceof MessageRouterError) throw error;
      const detail = error instanceof Error ? error.message.trim() : String(error);
      throw new MessageRouterError(
        'evaluation_failed',
        `Message content evaluation failed for room "${input.roomId}": ${detail || 'unknown error'}.`,
      );
    }
  }
}

export function findMessageMentions(
  message: string,
  candidates: readonly MessageRouteCandidate[],
): readonly MessageRouteCandidate[] {
  const tokens = mentionTokens(message);
  if (tokens.size === 0) return [];
  return candidates.filter((candidate) => candidateMentionForms(candidate).some((form) => tokens.has(form)));
}

function routeEveryone(
  input: MessageRouteInput,
  candidates: readonly MessageRouteCandidate[],
  leaderSessionId: string | null,
): MessageRoutingDecision {
  return decision(input, candidates.map(({ sessionId }) => sessionId), [], leaderSessionId, 'everyone', 'policy=everyone');
}

function routeLead(
  input: MessageRouteInput,
  candidates: readonly MessageRouteCandidate[],
  leaderSessionId: string | null,
): MessageRoutingDecision {
  if (!leaderSessionId || !candidates.some(({ sessionId }) => sessionId === leaderSessionId)) {
    throw new MessageRouterError(
      'no_leader',
      `Room "${input.roomId}" uses the "lead" routing policy but has no leader session.`,
    );
  }
  return decision(input, [leaderSessionId], [], leaderSessionId, 'lead', 'policy=lead');
}

function mentionDecision(
  input: MessageRouteInput,
  mentioned: readonly MessageRouteCandidate[],
  leaderSessionId: string | null,
): MessageRoutingDecision {
  const ids = mentioned.map(({ sessionId }) => sessionId);
  return decision(input, ids, ids, leaderSessionId, 'mention', `policy=auto; mention=${ids.join(',')}`);
}

function contentDecision(
  input: MessageRouteInput,
  best: MessageContentEvaluation,
  evaluations: readonly MessageContentEvaluation[],
  leaderSessionId: string | null,
): MessageRoutingDecision {
  const id = best.candidate.sessionId;
  const rationale = best.rationale?.replace(/\s+/g, ' ').trim() || 'semantic-match';
  const reason = `policy=auto; content=${id}; score=${best.score}; rationale=${rationale}`;
  return decision(input, [id], [], leaderSessionId, 'content', reason, evaluations);
}

function autoFallback(
  input: MessageRouteInput,
  candidates: readonly MessageRouteCandidate[],
  evaluations: readonly MessageContentEvaluation[],
  leaderSessionId: string | null,
): MessageRoutingDecision {
  if (leaderSessionId) {
    return decision(input, [leaderSessionId], [], leaderSessionId, 'leader', 'policy=auto; fallback=leader', evaluations);
  }
  const ids = candidates.map(({ sessionId }) => sessionId);
  return decision(input, ids, [], null, 'everyone', 'policy=auto; fallback=everyone', evaluations);
}

function decision(
  input: MessageRouteInput,
  recipientSessionIds: readonly string[],
  mentionedSessionIds: readonly string[],
  leaderSessionId: string | null,
  strategy: MessageRoutingStrategy,
  reason: string,
  evaluations: readonly MessageContentEvaluation[] = [],
): MessageRoutingDecision {
  return {
    policy: input.policy,
    recipientSessionIds,
    mentionedSessionIds,
    leaderSessionId,
    strategy,
    reason,
    evaluations,
  };
}

function uniqueBestEvaluation(
  evaluations: readonly MessageContentEvaluation[],
): MessageContentEvaluation | null {
  const ranked = [...evaluations].sort(compareEvaluations);
  const best = ranked[0];
  if (!best || best.score < MIN_CONTENT_SCORE) return null;
  const margin = best.score - (ranked[1]?.score ?? 0);
  return margin >= MIN_CONTENT_SCORE_MARGIN ? best : null;
}

function compareEvaluations(
  left: MessageContentEvaluation,
  right: MessageContentEvaluation,
): number {
  return right.score - left.score || left.candidate.sessionId.localeCompare(right.candidate.sessionId);
}

function normalizeEvaluations(
  evaluations: readonly MessageContentEvaluation[],
  candidates: readonly MessageRouteCandidate[],
): readonly MessageContentEvaluation[] {
  const allowed = new Map(candidates.map((candidate) => [candidate.sessionId, candidate]));
  return evaluations.flatMap((evaluation) => {
    const candidate = allowed.get(evaluation.candidate.sessionId);
    if (!candidate || !Number.isFinite(evaluation.score) || evaluation.score < 0 || evaluation.score > 1) {
      return [];
    }
    return [{ ...evaluation, candidate }];
  });
}

function mentionTokens(message: string): ReadonlySet<string> {
  const tokens = new Set<string>();
  for (const match of message.matchAll(/@([\p{L}\p{N}._-]+)/gu)) {
    const start = match.index ?? 0;
    if (!isMentionBoundary(message, start)) continue;
    const token = (match[1] ?? '').toLocaleLowerCase();
    tokens.add(token);
    tokens.add(token.replace(/[^\p{L}\p{N}]/gu, ''));
  }
  return tokens;
}

function isMentionBoundary(message: string, index: number): boolean {
  if (index === 0) return true;
  const previous = message[index - 1] ?? '';
  return !/[\p{L}\p{N}_]/u.test(previous) && previous !== '@' && previous !== '`';
}

function candidateMentionForms(candidate: MessageRouteCandidate): readonly string[] {
  const forms = [candidate.sessionId, candidate.agentId ?? '', slugify(candidate.name ?? '')]
    .filter(Boolean)
    .map((form) => form.toLocaleLowerCase());
  return [...new Set([...forms, ...forms.map((form) => form.replace(/[^\p{L}\p{N}]/gu, ''))])];
}

function slugify(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
}

function normalizeCandidates(
  candidates: readonly MessageRouteCandidate[],
): readonly MessageRouteCandidate[] {
  const seen = new Set<string>();
  return candidates.map((candidate) => {
    const sessionId = candidate.sessionId.trim();
    if (!sessionId || seen.has(sessionId)) {
      throw new MessageRouterError('invalid_candidates', `Invalid or duplicate member session id: "${sessionId}".`);
    }
    seen.add(sessionId);
    return { ...candidate, sessionId };
  });
}

function normalizeLeader(
  leaderSessionId: string | null,
  candidates: readonly MessageRouteCandidate[],
): string | null {
  const normalized = leaderSessionId?.trim() || null;
  return normalized && candidates.some(({ sessionId }) => sessionId === normalized) ? normalized : null;
}

function assertRoutingPolicy(policy: MessageRoutingPolicy): void {
  if (policy === 'everyone' || policy === 'lead' || policy === 'auto') return;
  throw new MessageRouterError('invalid_policy', `Unknown room routing policy: ${String(policy)}.`);
}

function noRecipients(roomId: string): MessageRouterError {
  return new MessageRouterError('no_recipients', `Room "${roomId}" has no member session to receive the message.`);
}
