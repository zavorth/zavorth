import type {
  MemoryWikiPageRef,
  MemoryWikiSearchRequest,
  MemoryWikiSearchResult,
  MemoryWikiUpsertRequest,
  MemoryWikiUpsertResult,
} from '../../../contracts/memory/HybridMemoryContract.js';
import type { WikiPageRecord } from '../contracts/GitMarkdownWikiContracts.js';
import { GitMarkdownWikiService } from './GitMarkdownWikiService.js';

export interface MemoryWikiServiceRuntime {
  now?: () => Date;
  storageDir?: string;
}

export class MemoryWikiService {
  private readonly gitWiki: GitMarkdownWikiService;

  constructor(runtime: MemoryWikiServiceRuntime = {}) {
    this.gitWiki = runtime.storageDir || runtime.now
      ? new GitMarkdownWikiService({
          now: runtime.now,
          storageDir: runtime.storageDir,
        })
      : GitMarkdownWikiService.getInstance();
  }

  public upsertPage(request: MemoryWikiUpsertRequest): MemoryWikiUpsertResult {
    return this.gitWiki.upsertPage(request);
  }

  public searchPages(request: MemoryWikiSearchRequest): MemoryWikiSearchResult {
    return this.gitWiki.searchPages(request);
  }

  public getPage(pageId: string): WikiPageRecord | null {
    return this.gitWiki.getPage(pageId);
  }

  public listPages(): readonly WikiPageRecord[] {
    return this.gitWiki.listPages();
  }

  public deletePage(pageId: string): boolean {
    return this.gitWiki.deletePage(pageId);
  }
}
