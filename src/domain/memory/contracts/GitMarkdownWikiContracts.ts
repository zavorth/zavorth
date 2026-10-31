import type {
  MemoryWikiPageRef,
  MemoryWikiPageStatus,
} from '../../../contracts/memory/HybridMemoryContract.js';

export interface WikiPageRecord extends MemoryWikiPageRef {
  readonly body: string;
  readonly tags: readonly string[];
  readonly sourceArtifactIds: readonly string[];
  readonly filePath: string;
  readonly author?: string;
  readonly createdAt?: string;
  readonly version?: number;
}

export interface WikiPageHistoryCommit {
  readonly commitHash: string;
  readonly author: string;
  readonly date: string;
  readonly message: string;
}

export interface WikiPageHistoryResult {
  readonly ok: boolean;
  readonly pageId: string;
  readonly filePath: string;
  readonly commits: readonly WikiPageHistoryCommit[];
  readonly error?: string | null;
}

export interface WikiRollbackResult {
  readonly ok: boolean;
  readonly pageId: string;
  readonly commitHash: string;
  readonly restoredContent?: string;
  readonly error?: string | null;
}

export interface WikiExportRequest {
  readonly pageId?: string;
  readonly format: 'markdown' | 'pdf' | 'docx' | 'xlsx' | 'html' | 'json';
  readonly outputDir?: string;
}

export interface WikiExportResult {
  readonly ok: boolean;
  readonly format: string;
  readonly fileName: string;
  readonly filePath: string;
  readonly byteLength: number;
  readonly pageCount?: number;
  readonly error?: string | null;
}

export interface GitMarkdownWikiConfig {
  readonly storageDir: string;
  readonly autoGitCommit: boolean;
  readonly gitAuthorName: string;
  readonly gitAuthorEmail: string;
}
