/**
 * Canonical surface identity contract.
 *
 * A surface identity link binds a principal runtime user to one account on
 * a chat surface. The record crosses the fs state-file boundary and must be
 * validated with the exported schema before use.
 */
import { z } from 'zod';

export const SurfaceIdentityLinkRecordSchema = z.object({
  principalId: z.string(),
  source: z.string(),
  sourceUserId: z.string(),
  linkedAt: z.string(),
  linkedBy: z.string().nullable(),
  verificationMethod: z.string().nullable(),
  status: z.enum(['active', 'revoked']),
  chatId: z.string().nullable(),
  sessionId: z.string().nullable(),
});

export type SurfaceIdentityLinkRecord = z.infer<typeof SurfaceIdentityLinkRecordSchema>;
