import { routeEffort, type EffortRouteCandidate, type EffortRouteKind } from '../../services/execution/EffortRouterService.js';
import { type ZavorthActionHandlerInput, type ZavorthActionResult } from './ZavorthActionContracts.js';

export async function effortRouteHandler(input: ZavorthActionHandlerInput): Promise<ZavorthActionResult> {
  const rawCandidates = Array.isArray(input.args.candidates) ? input.args.candidates : [];
  const candidates = rawCandidates.filter((candidate): candidate is EffortRouteCandidate => {
    if (!candidate || typeof candidate !== 'object') return false;
    const value = candidate as Record<string, unknown>;
    return Boolean(value.id && value.kind && typeof value.confidence === 'number');
  });
  const decision = routeEffort({
    candidates,
    preferredKind: typeof input.args.preferredKind === 'string' ? input.args.preferredKind as EffortRouteKind : null,
    riskCategory: typeof input.args.riskCategory === 'string' ? input.args.riskCategory as never : null,
    mutationRequested: input.args.mutationRequested === true,
  });
  return {
    ok: decision.selected !== null || candidates.length === 0,
    actionId: input.actionId,
    operation: input.operation,
    status: decision.policy.blocked ? 'blocked' : input.operation === 'action.preview' ? 'preview' : 'ok',
    summary: decision.explanation,
    lines: [
      `Selected: ${decision.selected?.id || 'none'}`,
      `Route: ${decision.selected?.kind || 'none'}`,
      `Policy: ${decision.policy.action || 'not applicable'}${decision.policy.approvalRequired ? ' (approval required)' : ''}`,
      ...decision.candidates.map((candidate) => `${candidate.id}: ${candidate.eligible ? 'eligible' : 'excluded'} score=${Number.isFinite(candidate.score) ? candidate.score.toFixed(2) : 'n/a'}${candidate.blockedReason ? ` — ${candidate.blockedReason}` : ''}`),
    ],
    data: decision as unknown as Record<string, unknown>,
    receipt: {
      id: decision.receipt.id,
      actionId: input.actionId,
      operation: input.operation,
      status: decision.policy.blocked ? 'blocked' : 'previewed',
      createdAt: decision.receipt.createdAt,
      sourceSurface: input.sourceSurface || null,
      actorId: input.actorId || null,
      summary: decision.explanation,
      data: { routeId: decision.receipt.routeId, routeKind: decision.receipt.routeKind },
    },
  };
}
