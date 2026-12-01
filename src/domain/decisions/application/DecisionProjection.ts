import {
  DECISION_CARD_VERSION,
  type DecisionCard,
} from '../../../contracts/decision/DecisionCardContract.js';
import {
  DECISION_CONTRACT_VERSION,
  type DecisionPurpose,
  type DecisionQuestion,
  type DecisionRequest,
  type DecisionState,
} from '../../../contracts/decision/DecisionContract.js';
import type {
  SurfaceAffordanceId,
  SurfaceProfile,
} from '../../../contracts/surface/SurfaceAffordanceContract.js';
import type {
  SurfaceBlock,
  SurfaceRenderedResponse,
  SurfaceRenderTarget,
  SurfaceResponse,
  SurfaceResponseTone,
} from '../../../contracts/surface/SurfaceResponseContract.js';
import {
  isSurfaceAffordanceEnabled,
  resolveSurfaceProfileForChannel,
} from '../../surface/application/surface-affordance/SurfaceProfiles.js';
import {
  SEMANTIC_CARD_CONTRACT_VERSION,
  type SemanticCard,
  type SemanticChoiceOption,
  type SemanticControl,
} from '../../surface/application/surface-projection/SemanticControlContract.js';
import {
  projectSemanticCard,
  type ProjectedSurfaceMessage,
} from '../../surface/application/surface-projection/projectSemanticCard.js';
import { renderSurfaceResponseForTarget } from '../../surface/application/surface-response/SurfaceResponseRenderers.js';

export interface DecisionSurfaceProjectionResult {
  readonly card: DecisionCard;
  readonly semanticCard: SemanticCard;
  readonly projected: ProjectedSurfaceMessage;
  readonly response: SurfaceResponse;
  readonly rendered: SurfaceRenderedResponse;
  readonly profile: SurfaceProfile;
}

const STATE_LABELS: Readonly<Record<DecisionState, string>> = {
  draft: 'Draft — not yet published',
  pending: 'Pending decision',
  answered: 'Decision recorded',
  denied: 'Denied',
  expired: 'Expired',
  cancelled: 'Cancelled',
  executing: 'Executing action...',
  completed: 'Completed',
  failed: 'Execution failed — safe to retry',
  uncertain: 'Approved, execution outcome unconfirmed — verify before retrying',
};

export function formatDecisionStateLabel(state: DecisionState): string {
  return STATE_LABELS[state];
}

function resolveRequiredAffordances(request: DecisionRequest): SurfaceAffordanceId[] {
  const required = new Set<SurfaceAffordanceId>(['text']);
  const hasOptions = request.questions.some((q) => q.options.length > 0);
  const hasMultiSelect = request.questions.some((q) => q.isMultiSelect);
  const hasWriteIn = request.questions.some((q) => q.allowWriteIn);

  if (hasOptions) required.add('inline_buttons');
  if (hasMultiSelect) required.add('multi_select');
  if (hasWriteIn) required.add('modal_form');
  if (request.blocks && request.blocks.length > 0) required.add('rich_embed_card');

  return [...required];
}

function buildTextFallback(request: DecisionRequest, stateLabel: string): string {
  const lines: string[] = [`[${stateLabel}] ${request.title}`];
  if (request.description) {
    lines.push(request.description);
  }
  for (const question of request.questions) {
    lines.push('');
    lines.push(question.question);
    if (question.options.length > 0) {
      question.options.forEach((opt, idx) => {
        const rec = opt.isRecommended ? ' (recommended)' : '';
        lines.push(`${idx + 1}. ${opt.label}${rec} -> /decide ${request.id} ${question.id} ${opt.id}`);
      });
    }
    if (question.allowWriteIn) {
      const hint = question.writeInPlaceholder ?? 'your answer';
      lines.push(`Reply with text (${hint}).`);
    }
  }
  return lines.join('\n');
}

function decisionTone(request: DecisionRequest): SurfaceResponseTone {
  switch (request.state) {
    case 'completed':
      return 'success';
    case 'failed':
    case 'denied':
      return 'danger';
    case 'uncertain':
    case 'expired':
      return 'warning';
    case 'pending':
      return request.riskLevel === 'critical' || request.riskLevel === 'high' ? 'warning' : 'info';
    default:
      return 'neutral';
  }
}

function decisionIntent(request: DecisionRequest): SemanticCard['intent'] {
  if (request.state === 'completed' || request.state === 'failed' || request.state === 'uncertain') {
    return 'receipt';
  }
  if (request.purpose === 'approval' || request.purpose === 'batch_permissions') {
    return 'approval';
  }
  return 'generic';
}

function semanticControlPurpose(purpose: DecisionPurpose): 'approval' | 'configuration' | 'generic' {
  if (purpose === 'approval' || purpose === 'batch_permissions') return 'approval';
  if (purpose === 'custom_config') return 'configuration';
  return 'generic';
}

/**
 * Pure projection from canonical DecisionRequest to surface-tailored DecisionCard.
 * Driven exclusively by declared SurfaceProfile affordances and limits — never
 * branches on channel or surface names.
 */
export function buildDecisionCard(
  request: DecisionRequest,
  profile: SurfaceProfile,
): DecisionCard {
  const stateLabel = formatDecisionStateLabel(request.state);
  const maxButtons = profile.limits?.maxButtons && profile.limits.maxButtons > 0
    ? profile.limits.maxButtons
    : Number.POSITIVE_INFINITY;
  const supportsButtons = isSurfaceAffordanceEnabled(profile, 'inline_buttons');

  const projectedQuestions: DecisionQuestion[] = request.questions.map((question) => {
    if (!supportsButtons || question.options.length <= maxButtons) {
      return question;
    }
    // The full option list stays in textFallback when the interactive budget is smaller.
    return {
      ...question,
      options: question.options.slice(0, maxButtons),
    };
  });

  const blocks: SurfaceBlock[] = isSurfaceAffordanceEnabled(profile, 'rich_embed_card')
    ? [...(request.blocks ?? [])]
    : [];

  return {
    version: DECISION_CARD_VERSION,
    contractVersion: DECISION_CONTRACT_VERSION,
    id: request.id,
    revision: request.revision,
    state: request.state,
    purpose: request.purpose,
    title: request.title,
    ...(request.description !== undefined ? { description: request.description } : {}),
    blocks,
    questions: projectedQuestions,
    ...(request.defaultOptionId !== undefined ? { defaultOptionId: request.defaultOptionId } : {}),
    expiresAt: request.expiresAt,
    ownerOnly: request.ownerOnly,
    priority: request.priority,
    ...(request.groupKey !== undefined ? { groupKey: request.groupKey } : {}),
    requires: resolveRequiredAffordances(request),
    textFallback: buildTextFallback(request, stateLabel),
    stateLabel,
  };
}

/**
 * Converts a DecisionCard into declarative semantic controls. Control display
 * and callback support are deliberately undecided here: projectSemanticCard
 * owns those surface-specific projection decisions.
 */
export function semanticCardFromDecision(input: {
  readonly request: DecisionRequest;
  readonly card: DecisionCard;
}): SemanticCard {
  const { request, card } = input;
  const controls: SemanticControl[] = [];

  if (card.state === 'pending') {
    for (const question of card.questions) {
      if (question.options.length > 0) {
        const options: SemanticChoiceOption[] = question.options.map((opt) => ({
          id: `${question.id}:${opt.id}`,
          label: opt.label,
          ...(opt.style ? { style: opt.style } : {}),
          ...(opt.description ? { description: opt.description } : {}),
          command: `/decide ${card.id} ${question.id} ${opt.id}`,
          callbackData: `decide:${card.id}:${card.revision}:${question.id}:${opt.id}`,
        }));
        controls.push({
          kind: 'choice_group',
          id: question.id,
          purpose: semanticControlPurpose(card.purpose),
          options,
          ...(card.defaultOptionId
            ? { defaultOptionId: `${question.id}:${card.defaultOptionId}` }
            : {}),
          required: true,
        });
      }

      if (question.allowWriteIn) {
        controls.push({
          kind: 'code_entry',
          id: `${question.id}:write-in`,
          label: question.question,
          ...(question.writeInPlaceholder
            ? { placeholder: question.writeInPlaceholder }
            : {}),
          command: `/decide ${card.id} ${question.id}`,
        });
      }
    }
  }

  return {
    version: SEMANTIC_CARD_CONTRACT_VERSION,
    id: card.id,
    intent: decisionIntent(request),
    title: card.title,
    summary: card.stateLabel,
    tone: decisionTone(request),
    bodyText: card.textFallback,
    controls,
    ...(card.blocks.length > 0 ? { blocks: [...card.blocks] } : {}),
    ...(card.expiresAt !== null ? { expiresAt: new Date(card.expiresAt).toISOString() } : {}),
    ownerOnly: card.ownerOnly,
    metadata: {
      decisionContract: DECISION_CONTRACT_VERSION,
      revision: card.revision,
      state: card.state,
      priority: card.priority,
      ...(card.groupKey ? { groupKey: card.groupKey } : {}),
    },
  };
}

function projectDecision(
  request: DecisionRequest,
  profile: SurfaceProfile,
  renderTarget: SurfaceRenderTarget,
): DecisionSurfaceProjectionResult {
  const card = buildDecisionCard(request, profile);
  const semanticCard = semanticCardFromDecision({ request, card });
  const projected = projectSemanticCard(semanticCard, profile);
  const rendered = renderSurfaceResponseForTarget(renderTarget, projected.surfaceResponse);
  return {
    card,
    semanticCard,
    projected,
    response: projected.surfaceResponse,
    rendered,
    profile,
  };
}

/**
 * End-to-end projection for the surface that will display the decision. The
 * channel resolves its declared profile; that profile chooses the render target.
 */
export function projectDecisionForChannel(
  request: DecisionRequest,
  channel: string,
  explicitProfile?: SurfaceProfile,
): DecisionSurfaceProjectionResult {
  const profile = explicitProfile ?? resolveSurfaceProfileForChannel(channel);
  return projectDecision(request, profile, profile.renderTarget);
}

/**
 * Compatibility entry point for callers that already hold a render target.
 * New callers should project for the viewing channel instead.
 */
export function renderDecisionForSurface(
  request: DecisionRequest,
  target: SurfaceRenderTarget,
  explicitProfile?: SurfaceProfile,
): DecisionSurfaceProjectionResult {
  const profile = explicitProfile ?? resolveSurfaceProfileForChannel(target);
  return projectDecision(request, profile, target);
}
