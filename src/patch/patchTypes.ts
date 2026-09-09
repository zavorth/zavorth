import { z } from 'zod';

export const patchChunkSchema = z.object({
  targetContent: z.string().min(1).max(256000),
  replacementContent: z.string().max(256000),
  startLine: z.number().int().min(1).max(2000000).optional(),
  endLine: z.number().int().min(1).max(2000000).optional(),
  startHash: z.string().max(64).optional(),
  signature: z.string().max(1024).optional(),
});

export type PatchChunk = z.infer<typeof patchChunkSchema>;

export const patchResultSchema = z.object({
  success: z.boolean(),
  patchedContent: z.string(),
  appliedCount: z.number().int().min(0),
  strategy: z.string().min(1).max(80),
  error: z.string().max(2000).optional(),
  suggestion: z.string().max(2000).optional(),
});

export type PatchResult = z.infer<typeof patchResultSchema>;

export type PatchAttempt = {
  applied: boolean;
  patchedContent: string;
  appliedCount: number;
  note: string | null;
};

/**
 * Single patch strategy. Implementations must be pure: they never touch disk
 * and never mutate their inputs, they return a new string on success.
 */
export interface IPatchStrategy {
  readonly id: string;
  tryApply(content: string, chunks: PatchChunk[]): PatchAttempt;
}

export function parsePatchChunks(input: unknown): PatchChunk[] {
  return z.array(patchChunkSchema).min(1).max(50).parse(input);
}
