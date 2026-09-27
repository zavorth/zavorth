/**
 * Inquiry prompt entity (Fase 31, F31.1).
 *
 * The root contract for an interactive inquiry: one or more questions,
 * a purpose tag, a timeout, an optional default option and an optional
 * defer button. The LLM authors this freely — there is no minimum or
 * maximum number of questions or options (rule 21).
 */

import { z } from 'zod';
import { InquiryQuestionZod } from './InquiryQuestion.js';

export const INQUIRY_PURPOSE_VALUES = [
  'approval',
  'batch_permissions',
  'clarification',
  'solution_picker',
  'custom_config',
] as const;

export const InquiryPurposeZod = z.enum(INQUIRY_PURPOSE_VALUES);

export const InquiryPromptEntityZod = z.object({
  id: z.string().min(1),
  correlationId: z.string().min(1),
  purpose: InquiryPurposeZod,
  title: z.string().min(1),
  description: z.string().optional(),
  questions: z.array(InquiryQuestionZod).min(1),
  timeoutMs: z.number().int().min(1000),
  defaultOptionId: z.string().optional(),
  allowDefer: z.boolean().optional(),
});

export type InquiryPurpose = z.infer<typeof InquiryPurposeZod>;

export type InquiryPromptEntity = z.infer<typeof InquiryPromptEntityZod>;
