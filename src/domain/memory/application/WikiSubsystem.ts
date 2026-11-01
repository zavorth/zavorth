import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../ecosystem/application/contracts/SelfConfigSubsystemContract.js';
import type { GitMarkdownWikiConfig } from '../contracts/GitMarkdownWikiContracts.js';
import { GitMarkdownWikiService } from './GitMarkdownWikiService.js';

export class WikiSubsystem implements SelfConfigSubsystem {
  public readonly id = 'wiki-plane';
  public readonly sensitivity = 'normal' as const;

  constructor(
    private readonly service: GitMarkdownWikiService = GitMarkdownWikiService.getInstance(),
  ) {}

  public describe(): SelfConfigDescription {
    const config = this.service.getConfig();
    const pages = this.service.listPages();

    return {
      summary: 'Sovereign Architecture Wiki Plane: Git-versioned Markdown knowledge base and doctrine.',
      state: {
        config,
        pageCount: pages.length,
        pages: pages.map((p) => ({ pageId: p.pageId, title: p.title, tags: p.tags, updatedAt: p.updatedAt })),
      },
      changeSchema: {
        type: 'object',
        properties: {
          autoGitCommit: {
            type: 'boolean',
            description: 'Whether to automatically record atomic git commits when wiki pages are updated.',
          },
          gitAuthorName: {
            type: 'string',
            description: 'Author name stamped on git wiki commits.',
          },
          gitAuthorEmail: {
            type: 'string',
            description: 'Author email stamped on git wiki commits.',
          },
        },
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const errors: string[] = [];

    if (change.autoGitCommit !== undefined && typeof change.autoGitCommit !== 'boolean') {
      errors.push('autoGitCommit must be a boolean.');
    }

    if (change.gitAuthorName !== undefined && typeof change.gitAuthorName !== 'string') {
      errors.push('gitAuthorName must be a string.');
    }

    if (change.gitAuthorEmail !== undefined && typeof change.gitAuthorEmail !== 'string') {
      errors.push('gitAuthorEmail must be a string.');
    }

    if (errors.length > 0) {
      return { ok: false, errors };
    }
    return { ok: true };
  }

  public async apply(change: Record<string, unknown>): Promise<Record<string, unknown>> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Invalid wiki-plane configuration: ${validation.errors?.join('; ')}`);
    }

    const applied: Record<string, unknown> = {};

    if (change.autoGitCommit !== undefined) {
      const val = typeof change.autoGitCommit === 'boolean' ? change.autoGitCommit : undefined;
      this.service.updateConfig({ autoGitCommit: val });
      if (val !== undefined) applied.autoGitCommit = val;
    }
    if (change.gitAuthorName !== undefined) {
      const val = typeof change.gitAuthorName === 'string' ? change.gitAuthorName.trim() : undefined;
      this.service.updateConfig({ gitAuthorName: val });
      if (val !== undefined) applied.gitAuthorName = val;
    }
    if (change.gitAuthorEmail !== undefined) {
      const val = typeof change.gitAuthorEmail === 'string' ? change.gitAuthorEmail.trim() : undefined;
      this.service.updateConfig({ gitAuthorEmail: val });
      if (val !== undefined) applied.gitAuthorEmail = val;
    }

    return applied;
  }

  public snapshot(): Record<string, unknown> {
    return {
      config: this.service.getConfig(),
    };
  }

  public async restore(snapshot: Record<string, unknown>): Promise<void> {
    if (snapshot && typeof snapshot.config === 'object' && snapshot.config !== null) {
      const cfg = snapshot.config as Partial<GitMarkdownWikiConfig>;
      this.service.updateConfig(cfg);
    }
  }
}
