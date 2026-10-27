/**
 * Inquiry prompt projection.
 *
 * Converts an InquiryPromptEntity into a SemanticCard so the affordance
 * engine renders the same inquiry natively on every surface — inline
 * buttons where buttons exist, checkboxes on modal surfaces, numbered
 * menus on headless terminals. Zero hardcoded channel checks.
 */

import type { InquiryPromptEntity } from '../../domain/interaction/InquiryPromptEntity.js';
import type { InquiryQuestion } from '../../domain/interaction/InquiryQuestion.js';
import {
  type SemanticCard,
  type SemanticControl,
  type SemanticChoiceOption,
} from './SemanticControlContract.js';
import { projectSemanticCard, type ProjectedSurfaceMessage } from './projectSemanticCard.js';
import { resolveSurfaceProfileForChannel } from '../surface-affordance/SurfaceProfileRegistry.js';
import type { SurfaceProfile } from '../../../../contracts/surface/SurfaceAffordanceContract.js';

function questionToOptions(question: InquiryQuestion): SemanticChoiceOption[] {
  const options: SemanticChoiceOption[] = [];
  const recommended = question.options.find((o: InquiryQuestion['options'][number]) => o.isRecommended);
  const rest = question.options.filter((o: InquiryQuestion['options'][number]) => !o.isRecommended);

  const push = (opt: (typeof question.options)[number]) => {
    options.push({
      id: opt.id,
      label: question.isMultiSelect ? `[ ] ${opt.label}` : opt.label,
      description: opt.description ?? null,
      command: null,
      callbackData: `inquiry:${question.id}:${opt.id}`,
    });
  };

  if (recommended) {
    push(recommended);
  }
  for (const opt of rest) {
    push(opt);
  }

  if (question.allowWriteIn) {
    options.push({
      id: `${question.id}:write-in`,
      label: question.writeInPlaceholder ?? 'Type your own answer',
      command: null,
      callbackData: `inquiry:${question.id}:write-in`,
    });
  }

  return options;
}

function questionToControl(question: InquiryQuestion): SemanticControl {
  return {
    kind: 'choice_group',
    id: question.id,
    purpose: 'generic',
    options: questionToOptions(question),
    required: true,
  };
}

export function inquiryToSemanticCard(prompt: InquiryPromptEntity): SemanticCard {
  const controls: SemanticControl[] = prompt.questions.map(questionToControl);

  if (prompt.allowDefer) {
    controls.push({
      kind: 'confirm',
      id: 'defer',
      purpose: 'generic',
      confirmLabel: 'Defer',
      cancelLabel: 'Cancel',
      confirmCallbackData: `inquiry:${prompt.id}:defer`,
      cancelCallbackData: `inquiry:${prompt.id}:cancel`,
      confirmCommand: null,
      cancelCommand: null,
    });
  }

  return {
    version: 'semantic-card/v1',
    id: prompt.id,
    intent: prompt.purpose === 'approval' ? 'approval' : 'generic',
    title: prompt.title,
    summary: prompt.description ?? null,
    bodyText: prompt.questions.length > 1
      ? `${prompt.questions.length} questions`
      : prompt.questions[0]?.question ?? '',
    controls,
  };
}

export function projectInquiryPrompt(
  prompt: InquiryPromptEntity,
  profile: SurfaceProfile,
): ProjectedSurfaceMessage {
  return projectSemanticCard(inquiryToSemanticCard(prompt), profile);
}

export function projectInquiryPromptForChannel(
  prompt: InquiryPromptEntity,
  channel: string,
): ProjectedSurfaceMessage {
  const profile = resolveSurfaceProfileForChannel(channel);
  return projectInquiryPrompt(prompt, profile);
}
