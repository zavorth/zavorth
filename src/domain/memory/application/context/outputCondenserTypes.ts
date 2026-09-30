import { z } from 'zod';

export const executionOutputSchema = z.object({
  command: z.string().max(1200),
  exitCode: z.number().int().nullable(),
  stdout: z.string().max(500000),
  stderr: z.string().max(500000),
  durationMs: z.number().min(0).max(3600000),
  timedOut: z.boolean().optional(),
});
export type ExecutionOutput = z.infer<typeof executionOutputSchema>;

export const condensedOutputSchema = z.object({
  summary: z.string().min(1).max(8000),
  detail: z.string().max(20000),
  exitCode: z.number().int().nullable(),
  charsBefore: z.number().int().min(0),
  charsAfter: z.number().int().min(0),
});
export type CondensedOutput = z.infer<typeof condensedOutputSchema>;

export type OutputCondenserOptions = {
  maxErrorLines?: number;
  maxDetailChars?: number;
  errorContextLines?: number;
};

export function parseExecutionOutput(input: unknown): ExecutionOutput {
  return executionOutputSchema.parse(input);
}
