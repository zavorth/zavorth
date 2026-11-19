import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import {
  HYBRID_MEMORY_CONTRACT_VERSION,
  type MemoryWikiPageRef,
  type MemoryWikiPageStatus,
  type MemoryWikiSearchRequest,
  type MemoryWikiSearchResult,
  type MemoryWikiUpsertRequest,
  type MemoryWikiUpsertResult,
} from '../../../contracts/memory/HybridMemoryContract.js';
import type {
  GitMarkdownWikiConfig,
  WikiExportRequest,
  WikiExportResult,
  WikiPageHistoryCommit,
  WikiPageHistoryResult,
  WikiPageRecord,
  WikiRollbackResult,
} from '../contracts/GitMarkdownWikiContracts.js';
import { UniversalDocumentGeneratorService } from '../../documents/application/UniversalDocumentGeneratorService.js';
import { logger } from '../../../logger.js';

export interface GitMarkdownWikiServiceOptions {
  storageDir?: string;
  autoGitCommit?: boolean;
  gitAuthorName?: string;
  gitAuthorEmail?: string;
  now?: () => Date;
  documentGenerator?: UniversalDocumentGeneratorService;
}

function parseFrontmatterStringList(rawValue: string): string[] {
  const normalized = rawValue.trim();
  if (!normalized) {
    return [];
  }

  if (normalized.startsWith('[') && normalized.endsWith(']')) {
    try {
      const parsed: unknown = JSON.parse(normalized);
      if (Array.isArray(parsed)) {
        return parsed.filter((value): value is string => typeof value === 'string');
      }
    } catch (error: unknown) {
      logger.warn(
        '[GitMarkdownWikiService] Invalid JSON frontmatter list; using comma-separated list parsing.',
        error,
      );
    }
  }

  return normalized
    .replace(/^\[/, '')
    .replace(/\]$/, '')
    .split(',')
    .map((value) => value.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean);
}

export class GitMarkdownWikiService {
  private static instance: GitMarkdownWikiService | null = null;

  private readonly storageDir: string;
  private autoGitCommit: boolean;
  private gitAuthorName: string;
  private gitAuthorEmail: string;
  private readonly now: () => Date;
  private readonly pages: Map<string, WikiPageRecord> = new Map();
  private readonly documentGenerator: UniversalDocumentGeneratorService;

  constructor(options: GitMarkdownWikiServiceOptions = {}) {
    this.storageDir = options.storageDir || path.join(process.cwd(), 'data', 'wiki');
    this.autoGitCommit = options.autoGitCommit ?? true;
    this.gitAuthorName = options.gitAuthorName || 'Zavorth Sovereign Agent';
    this.gitAuthorEmail = options.gitAuthorEmail || 'agent@zavorth.internal';
    this.now = options.now || (() => new Date());
    this.documentGenerator = options.documentGenerator || UniversalDocumentGeneratorService.getInstance();

    this.ensureDir();
    this.syncFromDisk();
    this.seedDefaultDoctrinePagesIfEmpty();
  }

  public static getInstance(options?: GitMarkdownWikiServiceOptions): GitMarkdownWikiService {
    if (!GitMarkdownWikiService.instance) {
      GitMarkdownWikiService.instance = new GitMarkdownWikiService(options);
    }
    return GitMarkdownWikiService.instance;
  }

  public getConfig(): Readonly<GitMarkdownWikiConfig> {
    return {
      storageDir: this.storageDir,
      autoGitCommit: this.autoGitCommit,
      gitAuthorName: this.gitAuthorName,
      gitAuthorEmail: this.gitAuthorEmail,
    };
  }

  public updateConfig(config: Partial<GitMarkdownWikiConfig>): void {
    if (config.autoGitCommit !== undefined) this.autoGitCommit = config.autoGitCommit;
    if (config.gitAuthorName !== undefined) this.gitAuthorName = config.gitAuthorName;
    if (config.gitAuthorEmail !== undefined) this.gitAuthorEmail = config.gitAuthorEmail;
  }

  public upsertPage(request: MemoryWikiUpsertRequest): MemoryWikiUpsertResult {
    const title = String(request.title || '').trim();
    const body = String(request.body || '').trim();
    const processedAt = this.now().toISOString();

    if (!title || !body) {
      return {
        ok: false,
        contractVersion: HYBRID_MEMORY_CONTRACT_VERSION,
        page: null,
        receiptId: this.receiptId('upsert', 'invalid'),
        processedAt,
        error: 'title and body are required',
      };
    }

    const pageId = this.slugify(title);
    const existing = this.pages.get(pageId);
    const version = (existing?.version ?? 0) + 1;
    const filePath = path.join(this.storageDir, `${pageId}.md`);

    const page: WikiPageRecord = {
      pageId,
      title,
      slug: pageId,
      status: 'published',
      updatedAt: processedAt,
      createdAt: existing?.createdAt || processedAt,
      body,
      tags: request.tags || existing?.tags || [],
      sourceArtifactIds: request.sourceArtifactIds || existing?.sourceArtifactIds || [],
      filePath,
      author: this.gitAuthorName,
      version,
    };

    // 1. Save to in-memory map
    this.pages.set(pageId, page);

    // 2. Persist to disk as markdown with frontmatter
    try {
      this.writePageToDisk(page);
    } catch (err: unknown) {
      logger.error('[GitMarkdownWikiService] Failed to write page to disk', err);
      return {
        ok: false,
        contractVersion: HYBRID_MEMORY_CONTRACT_VERSION,
        page: null,
        receiptId: this.receiptId('upsert', pageId),
        processedAt,
        error: `Filesystem error: ${err instanceof Error ? err.message : String(err)}`,
      };
    }

    // 3. Git commit if enabled
    if (this.autoGitCommit) {
      this.commitPageFile(filePath, `docs(wiki): update ${pageId} - ${title}`);
    }

    return {
      ok: true,
      contractVersion: HYBRID_MEMORY_CONTRACT_VERSION,
      page: this.toRef(page),
      receiptId: this.receiptId('upsert', pageId),
      processedAt,
      error: null,
    };
  }

  public getPage(pageId: string): WikiPageRecord | null {
    const id = this.slugify(pageId);
    const page = this.pages.get(id);
    if (page) return { ...page };

    // Try reading directly from disk if not yet indexed
    const filePath = path.join(this.storageDir, `${id}.md`);
    if (fs.existsSync(filePath)) {
      const loaded = this.readPageFromDisk(filePath);
      if (loaded) {
        this.pages.set(loaded.pageId, loaded);
        return { ...loaded };
      }
    }

    return null;
  }

  public listPages(options: { tag?: string; status?: MemoryWikiPageStatus } = {}): readonly WikiPageRecord[] {
    let list = Array.from(this.pages.values());

    if (options.status) {
      list = list.filter((p) => p.status === options.status);
    }
    if (options.tag) {
      const tagLower = options.tag.toLowerCase();
      list = list.filter((p) => p.tags.some((t) => t.toLowerCase() === tagLower));
    }

    return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public searchPages(request: MemoryWikiSearchRequest): MemoryWikiSearchResult {
    const query = String(request.query || '').trim().toLowerCase();
    const limit = Math.max(1, Math.min(Number(request.limit || 10), 25));

    const scored = Array.from(this.pages.values())
      .map((page) => {
        let score = 0;
        if (!query) return { page, score: 1 };

        if (page.title.toLowerCase().includes(query)) score += 10;
        if (page.pageId.toLowerCase().includes(query)) score += 8;
        if (page.tags.some((t) => t.toLowerCase().includes(query))) score += 5;
        if (page.body.toLowerCase().includes(query)) score += 2;

        return { page, score };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((item) => this.toRef(item.page));

    return {
      ok: true,
      contractVersion: HYBRID_MEMORY_CONTRACT_VERSION,
      pages: scored,
      receiptId: this.receiptId('search', this.slugify(query || 'all')),
      processedAt: this.now().toISOString(),
    };
  }

  public deletePage(pageId: string): boolean {
    const id = this.slugify(pageId);
    const page = this.pages.get(id);
    if (!page) return false;

    this.pages.delete(id);

    if (fs.existsSync(page.filePath)) {
      try {
        fs.unlinkSync(page.filePath);
        if (this.autoGitCommit) {
          this.commitPageDeletion(page.filePath, `docs(wiki): delete ${id} - ${page.title}`);
        }
      } catch (err: unknown) {
        logger.warn('[GitMarkdownWikiService] Error deleting file', err);
      }
    }

    return true;
  }

  public getPageHistory(pageId: string): WikiPageHistoryResult {
    const page = this.getPage(pageId);
    if (!page) {
      return {
        ok: false,
        pageId,
        filePath: '',
        commits: [],
        error: `Page "${pageId}" not found.`,
      };
    }

    try {
      const output = execFileSync(
        'git',
        ['log', '--pretty=format:%H|%an|%ad|%s', '--date=iso', '--', page.filePath],
        { encoding: 'utf-8', timeout: 10000, cwd: process.cwd() },
      );

      const commits: WikiPageHistoryCommit[] = output
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [commitHash, author, date, message] = line.split('|');
          return {
            commitHash: commitHash || '',
            author: author || '',
            date: date || '',
            message: message || '',
          };
        });

      return {
        ok: true,
        pageId: page.pageId,
        filePath: page.filePath,
        commits,
      };
    } catch {
      return {
        ok: true,
        pageId: page.pageId,
        filePath: page.filePath,
        commits: [],
      };
    }
  }

  public rollbackPage(pageId: string, commitHash: string): WikiRollbackResult {
    const page = this.getPage(pageId);
    if (!page) {
      return {
        ok: false,
        pageId,
        commitHash,
        error: `Page "${pageId}" not found.`,
      };
    }

    try {
      const relativePath = path.relative(process.cwd(), page.filePath).replace(/\\/g, '/');
      const content = execFileSync(
        'git',
        ['show', `${commitHash}:${relativePath}`],
        { encoding: 'utf-8', timeout: 10000, cwd: process.cwd() },
      );

      // Re-write file with historical content
      fs.writeFileSync(page.filePath, content, 'utf-8');

      // Re-index into memory
      const reloaded = this.readPageFromDisk(page.filePath);
      if (reloaded) {
        this.pages.set(reloaded.pageId, reloaded);
      }

      if (this.autoGitCommit) {
        this.commitPageFile(page.filePath, `docs(wiki): rollback ${page.pageId} to ${commitHash.slice(0, 7)}`);
      }

      return {
        ok: true,
        pageId: page.pageId,
        commitHash,
        restoredContent: content,
      };
    } catch (err: unknown) {
      return {
        ok: false,
        pageId: page.pageId,
        commitHash,
        error: `Rollback failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  public async exportWiki(request: WikiExportRequest): Promise<WikiExportResult> {
    try {
      const pagesToExport = request.pageId
        ? [this.getPage(request.pageId)].filter((p): p is WikiPageRecord => p !== null)
        : this.listPages({ status: 'published' });

      if (pagesToExport.length === 0) {
        return {
          ok: false,
          format: request.format,
          fileName: '',
          filePath: '',
          byteLength: 0,
          error: request.pageId ? `Page "${request.pageId}" not found.` : 'Wiki contains no pages to export.',
        };
      }

      const title = request.pageId
        ? pagesToExport[0].title
        : 'Zavorth Sovereign Engineering Wiki';

      const sections = pagesToExport.map((p) => ({
        heading: p.title,
        level: 1,
        paragraphs: [
          `Tags: ${p.tags.join(', ') || 'none'} | Updated: ${p.updatedAt.slice(0, 10)} | Author: ${p.author || 'Zavorth'}`,
          p.body,
        ],
      }));

      const generated = await this.documentGenerator.generate(
        {
          title,
          description: 'Official Sovereign Architectural Doctrine and Project Wiki',
          author: this.gitAuthorName,
          sections,
        },
        request.format,
      );

      const targetDir = request.outputDir || path.join(this.storageDir, 'exports');
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }

      const fullPath = path.join(targetDir, generated.fileName);
      fs.writeFileSync(fullPath, generated.buffer);

      return {
        ok: true,
        format: generated.format,
        fileName: generated.fileName,
        filePath: fullPath,
        byteLength: generated.byteLength,
        pageCount: generated.metadata.pageCount,
      };
    } catch (err: unknown) {
      return {
        ok: false,
        format: request.format,
        fileName: '',
        filePath: '',
        byteLength: 0,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  public syncFromDisk(): number {
    this.ensureDir();
    let loadedCount = 0;

    const files = fs.readdirSync(this.storageDir).filter((f) => f.endsWith('.md'));
    for (const file of files) {
      const fullPath = path.join(this.storageDir, file);
      const page = this.readPageFromDisk(fullPath);
      if (page) {
        this.pages.set(page.pageId, page);
        loadedCount++;
      }
    }

    return loadedCount;
  }

  private writePageToDisk(page: WikiPageRecord): void {
    const frontmatterLines: string[] = [
      '---',
      `pageId: ${page.pageId}`,
      `title: ${JSON.stringify(page.title)}`,
      `slug: ${page.slug}`,
      `status: ${page.status}`,
      `updatedAt: ${page.updatedAt}`,
      `createdAt: ${page.createdAt || page.updatedAt}`,
      `author: ${JSON.stringify(page.author || this.gitAuthorName)}`,
      `version: ${page.version || 1}`,
      `tags: [${page.tags.map((t) => JSON.stringify(t)).join(', ')}]`,
      `sourceArtifactIds: [${page.sourceArtifactIds.map((id) => JSON.stringify(id)).join(', ')}]`,
      '---',
      '',
      page.body,
    ];

    fs.writeFileSync(page.filePath, frontmatterLines.join('\n'), 'utf-8');
  }

  private readPageFromDisk(filePath: string): WikiPageRecord | null {
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      if (!content.startsWith('---')) {
        // Plain markdown without frontmatter
        const baseName = path.basename(filePath, '.md');
        const firstLine = content.split('\n')[0] || '';
        const title = firstLine.replace(/^#\s*/, '').trim() || baseName;
        return {
          pageId: baseName,
          title,
          slug: baseName,
          status: 'published',
          updatedAt: fs.statSync(filePath).mtime.toISOString(),
          createdAt: fs.statSync(filePath).birthtime.toISOString(),
          body: content,
          tags: ['imported'],
          sourceArtifactIds: [],
          filePath,
          author: this.gitAuthorName,
          version: 1,
        };
      }

      const secondDividerIdx = content.indexOf('\n---', 3);
      if (secondDividerIdx === -1) return null;

      const frontmatterRaw = content.slice(3, secondDividerIdx).trim();
      const body = content.slice(secondDividerIdx + 4).trim();

      const meta: Record<string, string> = {};
      const tags: string[] = [];
      let sourceArtifactIds: string[] = [];

      for (const line of frontmatterRaw.split('\n')) {
        const colonIdx = line.indexOf(':');
        if (colonIdx === -1) continue;
        const key = line.slice(0, colonIdx).trim();
        const rawVal = line.slice(colonIdx + 1).trim();

        if (key === 'tags') {
          tags.push(...parseFrontmatterStringList(rawVal));
        } else if (key === 'sourceArtifactIds') {
          sourceArtifactIds = parseFrontmatterStringList(rawVal);
        } else {
          meta[key] = rawVal.replace(/^["']|["']$/g, '');
        }
      }

      const pageId = meta.pageId || path.basename(filePath, '.md');
      const title = meta.title || pageId;

      return {
        pageId,
        title,
        slug: meta.slug || pageId,
        status: (meta.status as MemoryWikiPageStatus) || 'published',
        updatedAt: meta.updatedAt || new Date().toISOString(),
        createdAt: meta.createdAt,
        body,
        tags,
        sourceArtifactIds,
        filePath,
        author: meta.author || this.gitAuthorName,
        version: meta.version ? parseInt(meta.version, 10) : 1,
      };
    } catch (err: unknown) {
      logger.warn(`[GitMarkdownWikiService] Error reading page file ${filePath}`, err);
      return null;
    }
  }

  private seedDefaultDoctrinePagesIfEmpty(): void {
    if (this.pages.size > 0) return;

    this.upsertPage({
      title: 'Doctrine: Clean Architecture & Agnosticism',
      body: `# Doctrine: Clean Architecture & Agnosticism

1. **Agnostic Core**: Core business logic and agent runtimes must never be tightly coupled to a single proprietary provider or API.
2. **Pluggable Adapters**: All external capabilities operate through modular, pluggable interfaces.
3. **Local-First Priority**: Offline and local execution capability is treated as a first-class citizen.
4. **Zero Vendor Lock-in**: Zero hard dependency on cloud services or external models.
`,
      tags: ['doctrine', 'architecture', 'clean-code'],
    });

    this.upsertPage({
      title: 'Doctrine: Clean Code & Anti-Regression',
      body: `# Doctrine: Clean Code & Anti-Regression

1. **Zero Dead Code**: Never keep commented blocks, orphan variables, or temporary scratch files in production.
2. **Strict Typing**: The \`any\` type and untyped dynamic casting are strictly prohibited.
3. **No Lazy Code**: Never generate placeholder ellipses like \`// ... rest of code\`. Every file modification must deliver complete, unbroken code.
4. **Mandatory Automated Verification**: Never report success without passing full compilation, typing, and test verification.
`,
      tags: ['doctrine', 'clean-code', 'standards'],
    });

    this.upsertPage({
      title: 'Doctrine: English-First & Internationalization',
      body: `# Doctrine: English-First & Internationalization

1. **English-First Codebase**: 100% of code, variable names, functions, interfaces, types, comments, and commit messages are in English.
2. **Surface Localization**: User interfaces detect the user locale dynamically and render localized text without hardcoding Portuguese or English into components.
`,
      tags: ['doctrine', 'i18n', 'english-first'],
    });
  }

  private commitPageFile(filePath: string, message: string): void {
    try {
      execFileSync('git', ['add', filePath], { stdio: 'ignore', timeout: 5000, cwd: process.cwd() });
      execFileSync(
        'git',
        ['-c', `user.name=${this.gitAuthorName}`, '-c', `user.email=${this.gitAuthorEmail}`, 'commit', '-m', message, '--', filePath],
        { stdio: 'ignore', timeout: 5000, cwd: process.cwd() },
      );
    } catch {
      // Git command silently ignores if no changes or git not configured
    }
  }

  private commitPageDeletion(filePath: string, message: string): void {
    try {
      execFileSync('git', ['add', filePath], { stdio: 'ignore', timeout: 5000, cwd: process.cwd() });
      execFileSync(
        'git',
        ['-c', `user.name=${this.gitAuthorName}`, '-c', `user.email=${this.gitAuthorEmail}`, 'commit', '-m', message],
        { stdio: 'ignore', timeout: 5000, cwd: process.cwd() },
      );
    } catch {
      // Git command silently ignores
    }
  }

  private ensureDir(): void {
    if (!fs.existsSync(this.storageDir)) {
      fs.mkdirSync(this.storageDir, { recursive: true });
    }
  }

  private slugify(input: string): string {
    return input
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'untitled';
  }

  private toRef(page: WikiPageRecord): MemoryWikiPageRef {
    return {
      pageId: page.pageId,
      title: page.title,
      slug: page.slug,
      status: page.status,
      updatedAt: page.updatedAt,
    };
  }

  private receiptId(action: string, value: string): string {
    return `memory.wiki.${action}.${value}.receipt`;
  }
}
