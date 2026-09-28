/**
 * Durable progress card projection (Fase 11.5).
 *
 * Projects the durable progress card through the same affordance-driven
 * semantic card engine that renders inquiries (rule 18: zero hardcoded
 * channel checks). Every surface renders the card with the capabilities
 * it actually has — buttons get refresh actions, text channels get the
 * step list inline.
 */

import {
  SEMANTIC_CARD_CONTRACT_VERSION,
  type SemanticCard,
} from './SemanticControlContract.js';
import { projectSemanticCard, type ProjectedSurfaceMessage } from './projectSemanticCard.js';
import { resolveSurfaceProfileForChannel } from '../surface-affordance/index.js';
import type { DurableProgressCard, ProgressCardStatus } from '../../../progress/DurableProgressCard.js';

const STATUS_TONE: Record<ProgressCardStatus, SemanticCard['tone']> = {
  running: 'info',
  waiting_approval: 'warning',
  completed: 'success',
  failed: 'danger',
  cancelled: 'neutral',
};

export function progressCardToSemanticCard(card: DurableProgressCard): SemanticCard {
  const doneCount = card.plan.filter((step) => step.done).length;
  const stepLines = card.plan.map((step) => `${step.done ? '[x]' : '[ ]'} ${step.label}`);
  const fileLines = card.touchedFiles.length
    ? ['', 'Touched files:', ...card.touchedFiles.map((file) => `- ${file}`)]
    : [];

  return {
    version: SEMANTIC_CARD_CONTRACT_VERSION,
    id: `progress-card:${card.id}`,
    intent: 'status',
    title: card.title,
    summary: `${card.status} (${doneCount}/${card.plan.length} steps)`,
    tone: STATUS_TONE[card.status],
    bodyText: [...stepLines, ...fileLines].join('\n'),
    controls: [
      {
        kind: 'command_hint',
        id: 'progress-commands',
        commands: ['/status', '/tasks'],
      },
    ],
    metadata: {
      progressCard: true,
      taskId: card.taskId,
      sessionId: card.sessionId,
      status: card.status,
      executor: card.executor,
      updatedAt: card.updatedAt,
      surfaceAgnostic: true,
    },
  };
}

export function projectProgressCard(
  card: DurableProgressCard,
  profile: Parameters<typeof projectSemanticCard>[1],
): ProjectedSurfaceMessage {
  return projectSemanticCard(progressCardToSemanticCard(card), profile);
}

export function projectProgressCardForChannel(
  card: DurableProgressCard,
  channel: string,
): ProjectedSurfaceMessage {
  const profile = resolveSurfaceProfileForChannel(channel);
  return projectProgressCard(card, profile);
}
