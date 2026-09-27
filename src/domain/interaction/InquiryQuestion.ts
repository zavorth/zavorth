/**
 * Inquiry question (Fase 31, F31.1).
 *
 * A single question within an inquiry prompt. Supports single-select
 * (isMultiSelect=false, a radio), multi-select (checkboxes), a recommended
 * option highlighted at the top, and an optional free-text write-in field
 * for the operator to type any custom answer.
 */

import { z } from 'zod';
import { InquiryOptionZod } from './InquiryOption.js';

export const InquiryQuestionZod = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  isMultiSelect: z.boolean(),
  options: z.array(InquiryOptionZod).min(0),
  allowWriteIn: z.boolean(),
  writeInPlaceholder: z.string().optional(),
});

export type InquiryQuestion = z.infer<typeof InquiryQuestionZod>;
