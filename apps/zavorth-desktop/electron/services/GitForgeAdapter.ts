import { execFile } from 'node:child_process';
import type { WorkspaceGitIssueItem } from '../../src/core/contracts/IpcContracts';

export interface CreatePullRequestInput {
  readonly cwd: string;
  readonly title: string;
  readonly body?: string;
  readonly base?: string;
  readonly draft?: boolean;
}

export interface CreatePullRequestResult {
  readonly prUrl?: string;
}

export interface ListIssuesInput {
  readonly cwd: string;
  readonly limit: number;
  readonly state: 'open' | 'closed' | 'all';
}

export interface IGitForgeAdapter {
  readonly id: string;
  readonly displayName: string;
  readonly matchesRemoteUrl: (remoteUrl: string) => boolean;
  readonly createPullRequest: (input: CreatePullRequestInput) => Promise<CreatePullRequestResult>;
  readonly listIssues: (input: ListIssuesInput) => Promise<readonly WorkspaceGitIssueItem[]>;
}

function runForgeCli(
  bin: string,
  args: readonly string[],
  cwd: string,
  missingMessage: string,
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    execFile(
      bin,
      [...args],
      {
        cwd,
        timeout: 30_000,
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true,
      },
      (error, out, errOut) => {
        if (error) {
          const errno = error as NodeJS.ErrnoException;
          if (errno.code === 'ENOENT') {
            reject(new Error(missingMessage));
            return;
          }
          const detail = errOut.toString().trim() || error.message;
          reject(new Error(detail));
          return;
        }
        resolve(out.toString());
      },
    );
  });
}

export const GitHubCliForgeAdapter: IGitForgeAdapter = {
  id: 'github-cli',
  displayName: 'GitHub CLI (gh)',
  matchesRemoteUrl: (remoteUrl: string) => /github\.com/i.test(remoteUrl),
  async createPullRequest(input: CreatePullRequestInput): Promise<CreatePullRequestResult> {
    const args = ['pr', 'create', '--title', input.title, '--body', input.body ?? ''];
    if (input.base) args.push('--base', input.base);
    if (input.draft) args.push('--draft');

    const stdout = await runForgeCli(
      'gh',
      args,
      input.cwd,
      'GitHub CLI (gh) is not installed or not in PATH. Install gh and run "gh auth login".',
    );
    const urlMatch = stdout.match(/https?:\/\/\S+/);
    return { prUrl: urlMatch ? urlMatch[0] : stdout.trim() || undefined };
  },
  async listIssues(input: ListIssuesInput): Promise<readonly WorkspaceGitIssueItem[]> {
    const stdout = await runForgeCli(
      'gh',
      [
        'issue',
        'list',
        '--state',
        input.state,
        '--limit',
        String(input.limit),
        '--json',
        'number,title,url,state,labels',
      ],
      input.cwd,
      'GitHub CLI (gh) is not installed or not in PATH. Install gh and run "gh auth login".',
    );

    const parsed = JSON.parse(stdout || '[]') as Array<{
      number?: unknown;
      title?: unknown;
      url?: unknown;
      state?: unknown;
      labels?: Array<{ name?: unknown }>;
    }>;

    return Array.isArray(parsed)
      ? parsed
          .filter((item) => typeof item.number === 'number' && typeof item.title === 'string')
          .map((item) => ({
            number: item.number as number,
            title: (item.title as string).trim(),
            url: typeof item.url === 'string' ? item.url : '',
            state: typeof item.state === 'string' ? item.state : input.state.toUpperCase(),
            labels: Array.isArray(item.labels)
              ? item.labels
                  .map((label) => (typeof label?.name === 'string' ? label.name.trim() : ''))
                  .filter(Boolean)
              : [],
          }))
      : [];
  },
};

export const GitLabCliForgeAdapter: IGitForgeAdapter = {
  id: 'gitlab-cli',
  displayName: 'GitLab CLI (glab)',
  matchesRemoteUrl: (remoteUrl: string) => /gitlab\./i.test(remoteUrl),
  async createPullRequest(input: CreatePullRequestInput): Promise<CreatePullRequestResult> {
    const args = ['mr', 'create', '--title', input.title, '--description', input.body ?? '', '--yes'];
    if (input.base) args.push('--target-branch', input.base);
    if (input.draft) args.push('--draft');

    const stdout = await runForgeCli(
      'glab',
      args,
      input.cwd,
      'GitLab CLI (glab) is not installed or not in PATH. Install glab and run "glab auth login".',
    );
    const urlMatch = stdout.match(/https?:\/\/\S+/);
    return { prUrl: urlMatch ? urlMatch[0] : stdout.trim() || undefined };
  },
  async listIssues(input: ListIssuesInput): Promise<readonly WorkspaceGitIssueItem[]> {
    const args = ['issue', 'list', '--output', 'json', '--per-page', String(input.limit)];
    if (input.state === 'closed') args.push('--closed');
    else if (input.state === 'all') args.push('--all');

    const stdout = await runForgeCli(
      'glab',
      args,
      input.cwd,
      'GitLab CLI (glab) is not installed or not in PATH. Install glab and run "glab auth login".',
    );
    const parsed = JSON.parse(stdout || '[]') as Array<{
      iid?: unknown;
      title?: unknown;
      web_url?: unknown;
      state?: unknown;
      labels?: unknown[];
    }>;

    return Array.isArray(parsed)
      ? parsed
          .filter((item) => typeof item.iid === 'number' && typeof item.title === 'string')
          .map((item) => ({
            number: item.iid as number,
            title: (item.title as string).trim(),
            url: typeof item.web_url === 'string' ? item.web_url : '',
            state: typeof item.state === 'string' ? item.state.toUpperCase() : input.state.toUpperCase(),
            labels: Array.isArray(item.labels)
              ? item.labels.filter((l): l is string => typeof l === 'string' && l.trim().length > 0)
              : [],
          }))
      : [];
  },
};

export class GitForgeRegistry {
  private readonly adapters = new Map<string, IGitForgeAdapter>();

  public constructor(initialAdapters: readonly IGitForgeAdapter[] = [GitHubCliForgeAdapter, GitLabCliForgeAdapter]) {
    for (const adapter of initialAdapters) {
      this.adapters.set(adapter.id, adapter);
    }
  }

  public register(adapter: IGitForgeAdapter): () => void {
    this.adapters.set(adapter.id, adapter);
    return () => {
      this.adapters.delete(adapter.id);
    };
  }

  public resolveForRemoteUrl(remoteUrl: string): IGitForgeAdapter {
    const normalized = remoteUrl.trim();
    for (const adapter of this.adapters.values()) {
      if (normalized && adapter.matchesRemoteUrl(normalized)) {
        return adapter;
      }
    }
    return this.adapters.get('github-cli') ?? Array.from(this.adapters.values())[0]!;
  }
}

export const defaultGitForgeRegistry = new GitForgeRegistry();
