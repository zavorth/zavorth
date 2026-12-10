import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, basename } from 'node:path';
import type {
  IWorkspaceFileSystemPort,
  WorkspaceFileEntry,
} from '../domain/ports/IWorkspaceFileSystemPort.js';
import type { DocumentGitStatus } from '../domain/entities/EditorDocument.js';
import { logger } from '../../../../logger.js';

export interface LocalWorkspaceFileSystemOptions {
  readonly workspaceRoot: string;
  readonly ignoredDirectories?: readonly string[];
  readonly maxDepth?: number;
}

const DEFAULT_IGNORED = Object.freeze([
  'node_modules',
  '.git',
  '.next',
  'dist',
  'build',
  '.turbo',
  'coverage',
]);

export class LocalWorkspaceFileSystemAdapter implements IWorkspaceFileSystemPort {
  private readonly workspaceRoot: string;
  private readonly ignoredDirectories: Set<string>;
  private readonly maxDepth: number;

  public constructor(options: LocalWorkspaceFileSystemOptions) {
    this.workspaceRoot = resolve(options.workspaceRoot);
    this.ignoredDirectories = new Set(options.ignoredDirectories ?? DEFAULT_IGNORED);
    this.maxDepth = options.maxDepth ?? 8;
  }

  public async listTree(rootPath?: string): Promise<readonly WorkspaceFileEntry[]> {
    const targetDir = rootPath ? resolve(this.workspaceRoot, rootPath) : this.workspaceRoot;
    if (!existsSync(targetDir)) {
      return [];
    }
    return this.buildTree(targetDir, 0);
  }

  public async readFile(filePath: string): Promise<string> {
    const fullPath = this.resolveSafePath(filePath);
    if (!existsSync(fullPath)) {
      throw new Error(`File not found: ${filePath}`);
    }
    return readFileSync(fullPath, 'utf8');
  }

  public async writeFile(filePath: string, content: string): Promise<void> {
    const fullPath = this.resolveSafePath(filePath);
    writeFileSync(fullPath, content, 'utf8');
  }

  public async searchFiles(query: string, maxResults = 30): Promise<readonly string[]> {
    const normalizedQuery = query.toLowerCase().trim();
    if (!normalizedQuery) {
      return [];
    }

    const matches: string[] = [];
    const collectFiles = (dir: string, depth: number) => {
      if (depth > this.maxDepth || matches.length >= maxResults) return;
      try {
        const entries = readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory()) {
            if (!this.ignoredDirectories.has(entry.name)) {
              collectFiles(join(dir, entry.name), depth + 1);
            }
          } else {
            const relPath = relative(this.workspaceRoot, join(dir, entry.name)).replace(/\\/g, '/');
            if (relPath.toLowerCase().includes(normalizedQuery)) {
              matches.push(relPath);
              if (matches.length >= maxResults) return;
            }
          }
        }
      } catch (error) { logger.debug('Safe degrade on unreadable directories', error); }
    };

    collectFiles(this.workspaceRoot, 0);
    return matches;
  }

  private buildTree(dirPath: string, currentDepth: number): WorkspaceFileEntry[] {
    if (currentDepth > this.maxDepth) return [];
    const result: WorkspaceFileEntry[] = [];
    try {
      const entries = readdirSync(dirPath, { withFileTypes: true });
      // Sort directories first, then files alphabetically
      entries.sort((a, b) => {
        if (a.isDirectory() && !b.isDirectory()) return -1;
        if (!a.isDirectory() && b.isDirectory()) return 1;
        return a.name.localeCompare(b.name);
      });

      for (const entry of entries) {
        if (entry.isDirectory() && this.ignoredDirectories.has(entry.name)) {
          continue;
        }

        const fullPath = join(dirPath, entry.name);
        const relPath = relative(this.workspaceRoot, fullPath).replace(/\\/g, '/');
        const isDir = entry.isDirectory();

        const fileEntry: WorkspaceFileEntry = {
          path: relPath,
          name: entry.name,
          isDirectory: isDir,
          gitStatus: 'unmodified' as DocumentGitStatus,
          children: isDir ? this.buildTree(fullPath, currentDepth + 1) : undefined,
        };
        result.push(fileEntry);
      }
    } catch (error) { logger.debug('Return empty array on permission error', error); }
    return result;
  }

  private resolveSafePath(filePath: string): string {
    const fullPath = resolve(this.workspaceRoot, filePath);
    const rel = relative(this.workspaceRoot, fullPath);
    if (rel.startsWith('..') || rel.includes(':') && !fullPath.startsWith(this.workspaceRoot)) {
      throw new Error(`Path traversal denied: ${filePath}`);
    }
    return fullPath;
  }
}
