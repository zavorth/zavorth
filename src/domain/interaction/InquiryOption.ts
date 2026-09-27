/**
 * Inquiry option (Fase 31, F31.1).
 *
 * A single selectable answer inside an inquiry question. Options are
 * LLM-authored — the count, labels, descriptions and recommendations are
 * decided by the agent in context, never by the contract (rule 21).
 */

import { z } from 'zod';
import { InquiryActionPayloadZod } from './InquiryActionPayload.js';

export const InquiryOptionZod = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  description: z.string().optional(),
  isRecommended: z.boolean().optional(),
  actionPayload: InquiryActionPayloadZod.optional(),
});

export type InquiryOption = z.infer<typeof InquiryOptionZod>;
