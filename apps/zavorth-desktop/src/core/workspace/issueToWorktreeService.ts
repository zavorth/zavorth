import type {
  WorkspaceGitIssueItem,
  WorkspaceGitOpPayload,
  WorkspaceGitOpResult,
} from '../../../electron/bridge/IpcContracts';

export interface IssueWorktreeSpec {
  readonly worktreeName: string;
  readonly branchName: string;
  readonly sessionTitle: string;
  readonly initialPrompt: string;
}

export interface StartIssueInWorktreeResult {
  readonly ok: boolean;
  readonly worktreePath?: string;
  readonly branchName?: string;
  readonly sessionId?: string;
  readonly sessionTitle?: string;
  readonly initialPrompt?: string;
  readonly error?: string;
}

export interface StartIssueInWorktreeDeps {
  readonly cwd?: string;
  readonly workspaceGitOp: (payload: WorkspaceGitOpPayload) => Promise<WorkspaceGitOpResult>;
  readonly createLinkedSession?: (input: {
    readonly title: string;
    readonly cwd: string;
    readonly initialPrompt: string;
  }) => Promise<string | null> | string | null;
}

export function slugifyIssueTitle(title: string): string {
  const normalized = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return normalized || 'task';
}

export function buildIssueWorktreeSpec(issue: WorkspaceGitIssueItem): IssueWorktreeSpec {
  const slug = slugifyIssueTitle(issue.title);
  const worktreeName = `issue-${issue.number}-${slug}`;
  const branchName = `issue/${issue.number}-${slug}`;
  const sessionTitle = `#${issue.number} ${issue.title}`.slice(0, 72);
  const labelSuffix = issue.labels.length > 0 ? `\nLabels: ${issue.labels.join(', ')}` : '';
  const urlSuffix = issue.url ? `\nURL: ${issue.url}` : '';
  const initialPrompt = `Work on Issue #${issue.number}: ${issue.title}${urlSuffix}${labelSuffix}\n\nInspect the relevant code, propose a concise plan, and implement the fix in this isolated worktree.`;

  return {
    worktreeName,
    branchName,
    sessionTitle,
    initialPrompt,
  };
}

export async function startIssueInWorktree(
  issue: WorkspaceGitIssueItem,
  deps: StartIssueInWorktreeDeps,
): Promise<StartIssueInWorktreeResult> {
  const spec = buildIssueWorktreeSpec(issue);
  try {
    const res = await deps.workspaceGitOp({
      op: 'worktree',
      cwd: deps.cwd,
      action: 'add',
      name: spec.worktreeName,
      branch: spec.branchName,
    });

    if (!res.ok || !res.worktree?.path) {
      return {
        ok: false,
        error: res.error || `Failed to create worktree for issue #${issue.number}.`,
      };
    }

    let sessionId: string | undefined;
    if (deps.createLinkedSession) {
      const created = await deps.createLinkedSession({
        title: spec.sessionTitle,
        cwd: res.worktree.path,
        initialPrompt: spec.initialPrompt,
      });
      if (created) {
        sessionId = created;
      }
    }

    return {
      ok: true,
      worktreePath: res.worktree.path,
      branchName: res.worktree.branch || spec.branchName,
      sessionId,
      sessionTitle: spec.sessionTitle,
      initialPrompt: spec.initialPrompt,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
