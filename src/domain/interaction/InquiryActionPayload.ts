/**
 * Inquiry action payload (Fase 31, F31.1).
 *
 * Binds an inquiry option to the tool, command or governance action it
 * represents, including the risk level and a suggested lease duration.
 * The LLM fills this freely; the operator's final choice overrides any
 * suggestion (rule 21).
 */

import { z } from 'zod';

export const InquiryActionPayloadZod = z.object({
  toolName: z.string().min(1),
  command: z.string().optional(),
  riskLevel: z.enum(['safe', 'low', 'medium', 'high', 'critical']).optional(),
  suggestedDurationMinutes: z.number().int().min(1).optional(),
});

export type InquiryActionPayload = z.infer<typeof InquiryActionPayloadZod>;
