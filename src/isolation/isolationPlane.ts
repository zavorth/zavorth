import path from 'node:path';
import { CopyBackend } from './copyBackend.js';
import { StaticExecutionAdvisor, type ExecutionTierSuggestion, type IExecutionAdvisor } from './executionAdvisor.js';
import { GitWorktreeBackend } from './gitWorktreeBackend.js';
import { GovernanceMetricsLedger, sharedGovernanceMetrics } from '../observability/governanceMetrics.js';
import type { IIsolationBackend, IsolatedWorkspace, IsolationBackendKind, IsolationMode, IsolationReceipt } from './isolationTypes.js';
import { parseIsolationRequest } from './isolationTypes.js';
import { resolveUserIsolationPreference } from './userIsolationPreference.js';
import type { GitWorktreeManager } from '../domain/execution/agents/worktree/GitWorktreeManager.js';

export type { IIsolationBackend, IsolatedWorkspace, IsolationBackendKind, IsolationMode, IsolationReceipt };

export type IsolationPlaneOptions = {
  mode?: IsolationMode | null;
  projectRoot?: string | null;
  runRoot?: string | null;
  maxCopyFiles?: number;
  maxCopyBytes?: number;
  worktreeManager?: GitWorktreeManager | null;
  executionAdvisor?: IExecutionAdvisor | null;
  metrics?: GovernanceMetricsLedger | null;
  now?: () => Date;
};

export type ProvisionedIsolation = {
  workspace: IsolatedWorkspace;
  receipt: IsolationReceipt;
};

function normalizeMode(value: unknown): IsolationMode | null {
  const text = String(value ?? '').trim().toLowerCase();
  if (text === 'copy' || text === 'worktree' || text === 'auto') return text;
  return null;
}

/**
 * Single workspace-isolation entry point. Resolves copy vs git-worktree per
 * request, falls back to copy whenever worktrees are unavailable, and records
 * which backend served each rehearsal. Existing engines stay authoritative
 * for validation; this plane only owns provisioning, diff, and disposal.
 */
export class IsolationPlane {
  private readonly mode: IsolationMode;
  private readonly runRoot: string | null;
  private readonly copyBackend: CopyBackend;
  private readonly worktreeBackend: GitWorktreeBackend;
  private readonly executionAdvisor: IExecutionAdvisor;
  private readonly metrics: GovernanceMetricsLedger;

  constructor(options: IsolationPlaneOptions = {}) {
    const userPreference = options.projectRoot
      ? resolveUserIsolationPreference(options.projectRoot).mode
      : null;
    this.mode = normalizeMode(options.mode)
      || userPreference
      || normalizeMode(process.env.ZAVORTH_SPECULATIVE_ISOLATION)
      || 'copy';
    this.runRoot = options.runRoot || null;
    this.copyBackend = new CopyBackend({ maxCopyFiles: options.maxCopyFiles, maxCopyBytes: options.maxCopyBytes });
    this.worktreeBackend = new GitWorktreeBackend(options.worktreeManager || undefined);
    this.executionAdvisor = options.executionAdvisor || new StaticExecutionAdvisor();
    this.metrics = options.metrics || sharedGovernanceMetrics();
  }

  public getBackend(kind: IsolationBackendKind): IIsolationBackend {
    return kind === 'git-worktree' ? this.worktreeBackend : this.copyBackend;
  }

  public getWorktreeManager(): GitWorktreeManager {
    return this.worktreeBackend.getManager();
  }

  public resolveMode(): IsolationMode {
    return this.mode;
  }

  public async prepare(input: unknown): Promise<ProvisionedIsolation> {
    const startedAt = Date.now();
    const request = parseIsolationRequest(input);
    const withTarget = this.withDefaultTarget(request);
    const record = (workspace: IsolatedWorkspace, receipt: IsolationReceipt): ProvisionedIsolation => {
      this.metrics.recordIsolation({
        backend: receipt.backend,
        fallbackFrom: receipt.fallbackFrom,
        durationMs: Date.now() - startedAt,
      });
      return { workspace, receipt };
    };
    if (this.mode === 'copy') {
      const workspace = await this.copyBackend.prepare(withTarget);
      return record(workspace, { backend: 'copy', fallbackFrom: null, workspacePath: workspace.path });
    }
    if (await this.worktreeBackend.isAvailable(request.workspaceRoot)) {
      try {
        const workspace = await this.worktreeBackend.prepare(withTarget);
        return record(workspace, { backend: 'git-worktree', fallbackFrom: null, workspacePath: workspace.path });
      } catch {
        const workspace = await this.copyBackend.prepare(withTarget);
        return record(workspace, { backend: 'copy', fallbackFrom: 'git-worktree', workspacePath: workspace.path });
      }
    }
    const workspace = await this.copyBackend.prepare(withTarget);
    return record(workspace, {
      backend: 'copy',
      fallbackFrom: this.mode === 'auto' ? null : 'git-worktree',
      workspacePath: workspace.path,
    });
  }

  public recordTouchedFiles(workspace: IsolatedWorkspace, touchedFiles: string[]): void {
    if (workspace.kind !== 'copy') return;
    this.copyBackend.recordTouchedFiles(workspace.path, touchedFiles);
  }

  public async getDiff(workspace: IsolatedWorkspace): Promise<string> {
    return this.getBackend(workspace.kind).getDiff(workspace);
  }

  public suggestExecution(workspace: IsolatedWorkspace): ExecutionTierSuggestion {
    const suggestion = this.executionAdvisor.suggestTier(workspace);
    this.metrics.recordExecutionTier(suggestion.tier);
    return suggestion;
  }

  public async dispose(workspace: IsolatedWorkspace): Promise<boolean> {
    return this.getBackend(workspace.kind).dispose(workspace);
  }

  private withDefaultTarget(request: { workspaceRoot: string; runId: string; round?: number; targetPath?: string; baseBranch?: string }): {
    workspaceRoot: string; runId: string; round?: number; targetPath: string; baseBranch?: string;
  } {
    if (request.targetPath) return { ...request, targetPath: request.targetPath };
    const root = this.runRoot || path.join(request.workspaceRoot, '..');
    return { ...request, targetPath: path.join(root, request.runId, `round-${request.round ?? 0}`, 'workspace') };
  }
}
