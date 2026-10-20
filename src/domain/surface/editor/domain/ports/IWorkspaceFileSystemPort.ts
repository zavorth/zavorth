import type { DocumentGitStatus } from '../entities/EditorDocument.js';

export interface WorkspaceFileEntry {
  readonly path: string;
  readonly name: string;
  readonly isDirectory: boolean;
  readonly size?: number;
  readonly gitStatus?: DocumentGitStatus;
  readonly children?: readonly WorkspaceFileEntry[];
}

export interface IWorkspaceFileSystemPort {
  listTree(rootPath?: string): Promise<readonly WorkspaceFileEntry[]>;
  readFile(path: string): Promise<string>;
  writeFile(path: string, content: string): Promise<void>;
  searchFiles(query: string, maxResults?: number): Promise<readonly string[]>;
}
