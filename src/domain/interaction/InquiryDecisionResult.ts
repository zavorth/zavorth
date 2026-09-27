/**
 * Inquiry decision result (Fase 31, F31.1).
 *
 * The typed answer the operator gives to an inquiry prompt. Carries the
 * selected option ids per question, any custom write-in text, whether
 * the operator deferred, and the raw status for the coordinator.
 */

import { z } from 'zod';

export const INQUIRY_DECISION_STATUS_VALUES = [
  'resolved',
  'deferred',
  'cancelled',
  'timeout',
] as const;

export const InquiryDecisionStatusZod = z.enum(INQUIRY_DECISION_STATUS_VALUES);

export const InquiryQuestionAnswerZod = z.object({
  questionId: z.string().min(1),
  selectedOptionIds: z.array(z.string().min(1)),
  writeInText: z.string().optional(),
});

export const InquiryDecisionResultZod = z.object({
  promptId: z.string().min(1),
  status: InquiryDecisionStatusZod,
  answers: z.array(InquiryQuestionAnswerZod),
});

export type InquiryDecisionStatus = z.infer<typeof InquiryDecisionStatusZod>;

export type InquiryQuestionAnswer = z.infer<typeof InquiryQuestionAnswerZod>;

export type InquiryDecisionResult = z.infer<typeof InquiryDecisionResultZod>;
