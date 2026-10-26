import { DEFAULT_POSTURES, type RiskPolicyCategoryId } from '../../../../domain/security/RiskPolicyEngine.js';
import {
  EffortRouteExecutorService,
  type EffortRouteExecutionContext,
} from '../../../../domain/execution/execution/EffortRouteExecutorService.js';
import { routeEffort, type EffortRouteCandidate, type EffortRouteKind } from '../../../../domain/execution/execution/EffortRouterService.js';
import { type ZavorthActionHandlerInput, type ZavorthActionResult } from './ZavorthActionContracts.js';

function riskCategory(value: unknown): RiskPolicyCategoryId | null {
  if (typeof value !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(DEFAULT_POSTURES, value)
    ? value as RiskPolicyCategoryId
    : null;
}

function executionContext(input: ZavorthActionHandlerInput): EffortRouteExecutionContext {
  const payload = input.args.payload;
  return {
    actorId: input.actorId || undefined,
    approvalId: input.approvalId || null,
    ...(payload && typeof payload === 'object' && !Array.isArray(payload)
      ? { actionPayload: payload as Record<string, unknown> }
      : {}),
    ...(typeof input.args.instanceProfile === 'string' ? { instanceProfile: input.args.instanceProfile } : {}),
  };
}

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
    riskCategory: riskCategory(input.args.riskCategory),
    mutationRequested: input.args.mutationRequested === true,
  });
  if (input.operation === 'action.apply') {
    const execution = await new EffortRouteExecutorService().execute(decision, executionContext(input));
    return {
      ok: execution.ok,
      actionId: input.actionId,
      operation: input.operation,
      status: execution.status === 'completed'
        ? 'applied'
        : execution.status === 'approval_required'
          ? 'approval_required'
          : 'blocked',
      summary: execution.summary,
      lines: [
        `Selected: ${decision.selected?.id || 'none'}`,
        `Route: ${execution.routeKind}`,
        `Execution: ${execution.status} in ${execution.receipt.durationMs}ms`,
      ],
      ...(execution.data ? { data: execution.data } : {}),
      receipt: {
        id: execution.receipt.id,
        actionId: input.actionId,
        operation: input.operation,
        status: execution.status === 'completed'
          ? 'applied'
          : execution.status === 'approval_required'
            ? 'approval_required'
            : execution.status === 'blocked'
              ? 'blocked'
              : 'failed',
        createdAt: execution.receipt.createdAt,
        sourceSurface: input.sourceSurface || null,
        actorId: input.actorId || null,
        summary: execution.summary,
        data: { routeId: execution.receipt.routeId, routeKind: execution.receipt.routeKind },
      },
    };
  }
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
