import fs from 'node:fs';
import path from 'node:path';
import { buildUnifiedDiff, copyWorkspace } from '../domain/execution/autonomy/ZavorthSpeculativeWorkspaceOperations.js';
import { removeDirIfExists } from './gitWorktreeBackend.js';
import type { IIsolationBackend, IsolatedWorkspace, IsolationRequest } from './isolationTypes.js';

export type CopyBackendOptions = {
  maxCopyFiles?: number;
  maxCopyBytes?: number;
};

/**
 * Copy backend. Preserves the established speculative-rehearsal semantics:
 * a filtered copy under the run root, unified diff against the source.
 * Always available, so it doubles as the universal fallback.
 */
export class CopyBackend implements IIsolationBackend {
  public readonly kind = 'copy' as const;
  private readonly maxCopyFiles: number;
  private readonly maxCopyBytes: number;
  private readonly origins = new Map<string, string>();
  private readonly touchedByPath = new Map<string, string[]>();

  constructor(options: CopyBackendOptions = {}) {
    this.maxCopyFiles = Math.max(50, options.maxCopyFiles || 4500);
    this.maxCopyBytes = Math.max(1024 * 1024, options.maxCopyBytes || 180 * 1024 * 1024);
  }

  public async isAvailable(_workspaceRoot: string): Promise<boolean> {
    return true;
  }

  public async prepare(request: IsolationRequest): Promise<IsolatedWorkspace> {
    const targetPath = request.targetPath || path.resolve(request.workspaceRoot);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    copyWorkspace(path.resolve(request.workspaceRoot), targetPath, this.maxCopyFiles, this.maxCopyBytes);
    this.origins.set(targetPath, path.resolve(request.workspaceRoot));
    this.touchedByPath.set(targetPath, []);
    return {
      kind: 'copy',
      path: targetPath,
      createdAt: new Date().toISOString(),
    };
  }

  public recordTouchedFiles(sandboxPath: string, touchedFiles: string[]): void {
    this.touchedByPath.set(sandboxPath, [...touchedFiles]);
  }

  public async getDiff(workspace: IsolatedWorkspace): Promise<string> {
    const original = this.origins.get(workspace.path);
    if (!original) return '';
    return buildUnifiedDiff({
      originalWorkspace: original,
      sandboxWorkspace: workspace.path,
      touchedFiles: this.touchedByPath.get(workspace.path) || [],
    });
  }

  public async dispose(workspace: IsolatedWorkspace): Promise<boolean> {
    this.origins.delete(workspace.path);
    this.touchedByPath.delete(workspace.path);
    return removeDirIfExists(workspace.path);
  }
}
