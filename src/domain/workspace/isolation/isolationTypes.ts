import { z } from 'zod';

export const isolationModeSchema = z.enum(['copy', 'worktree', 'auto']);
export type IsolationMode = z.infer<typeof isolationModeSchema>;

export const isolationBackendKindSchema = z.enum(['copy', 'git-worktree']);
export type IsolationBackendKind = z.infer<typeof isolationBackendKindSchema>;

export const isolationRequestSchema = z.object({
  workspaceRoot: z.string().min(1).max(2048),
  runId: z.string().min(1).max(160),
  round: z.number().int().min(0).max(100).optional(),
  targetPath: z.string().min(1).max(2048).optional(),
  baseBranch: z.string().max(256).optional(),
});
export type IsolationRequest = z.infer<typeof isolationRequestSchema>;

export const isolatedWorkspaceSchema = z.object({
  kind: isolationBackendKindSchema,
  path: z.string().min(1).max(2048),
  worktreeId: z.string().max(160).optional(),
  branch: z.string().max(256).optional(),
  baseBranch: z.string().max(256).optional(),
  createdAt: z.string().max(64),
});
export type IsolatedWorkspace = z.infer<typeof isolatedWorkspaceSchema>;

export type IsolationReceipt = {
  backend: IsolationBackendKind;
  fallbackFrom: IsolationBackendKind | null;
  workspacePath: string;
};

/**
 * Workspace isolation backend. Implementations must never touch the source
 * workspace: prepare yields an isolated directory, dispose removes only what
 * prepare created.
 */
export interface IIsolationBackend {
  readonly kind: IsolationBackendKind;
  isAvailable(workspaceRoot: string): Promise<boolean>;
  prepare(request: IsolationRequest): Promise<IsolatedWorkspace>;
  getDiff(workspace: IsolatedWorkspace): Promise<string>;
  dispose(workspace: IsolatedWorkspace): Promise<boolean>;
}

export function parseIsolationRequest(input: unknown): IsolationRequest {
  return isolationRequestSchema.parse(input);
}
