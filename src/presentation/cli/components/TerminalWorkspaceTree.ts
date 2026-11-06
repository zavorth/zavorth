import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export type GitFileBadge = 'M' | 'A' | 'D' | '?' | ' ';

export interface WorkspaceTreeNode {
  readonly name: string;
  readonly relativePath: string;
  readonly directory: boolean;
  readonly badge: GitFileBadge;
  readonly depth: number;
  readonly children: readonly WorkspaceTreeNode[];
}

export interface WorkspaceTreeSnapshot {
  readonly root: string;
  readonly nodes: readonly WorkspaceTreeNode[];
  readonly totalFiles: number;
  readonly truncated: boolean;
}

export interface GitStatusReader {
  readPorcelain(cwd: string): string;
}

const DEFAULT_MAX_FILES = 200;
const IGNORED_NAMES: ReadonlySet<string> = new Set(['node_modules', '.git', 'dist', 'coverage', '.next']);

export function parseGitPorcelain(output: string): Map<string, GitFileBadge> {
  const badges = new Map<string, GitFileBadge>();
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (line.length < 4) continue;
    const index = line[0] || ' ';
    const worktree = line[1] || ' ';
    const pathPart = line.slice(3).split(' -> ').pop() || '';
    const normalized = pathPart.replace(/\//g, sep);
    if (!normalized) continue;
    const badge: GitFileBadge =
      index === 'A' || worktree === 'A'
        ? 'A'
        : index === 'D' || worktree === 'D'
          ? 'D'
          : index === '?' || worktree === '?'
            ? '?'
            : index === 'M' || worktree === 'M'
              ? 'M'
              : ' ';
    const current = badges.get(normalized);
    if (current === undefined || (current === ' ' && badge !== ' ')) badges.set(normalized, badge);
  }
  return badges;
}

export function createProcessGitStatusReader(timeoutMs = 3000): GitStatusReader {
  return {
    readPorcelain: (cwd: string): string => {
      try {
        const result = spawnSync('git', ['status', '--porcelain=v1', '--untracked-files=normal'], {
          cwd,
          encoding: 'utf8',
          timeout: timeoutMs,
          windowsHide: true,
        });
        return typeof result.stdout === 'string' ? result.stdout : '';
      } catch {
        return '';
      }
    },
  };
}

export function badgeForPath(relativePath: string, badges: ReadonlyMap<string, GitFileBadge>): GitFileBadge {
  const direct = badges.get(relativePath);
  if (direct && direct !== ' ') return direct;
  const prefix = `${relativePath}${sep}`;
  for (const [path, badge] of badges) {
    if (path.startsWith(prefix) && badge !== ' ') return badge;
  }
  return ' ';
}

export interface WorkspaceTreeOptions {
  readonly maxFiles?: number;
  readonly git?: GitStatusReader;
}

export function buildWorkspaceTree(root: string, options: WorkspaceTreeOptions = {}): WorkspaceTreeSnapshot {
  const maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES;
  let badges = new Map<string, GitFileBadge>();
  if (options.git) {
    try {
      badges = parseGitPorcelain(options.git.readPorcelain(root));
    } catch {
      badges = new Map<string, GitFileBadge>();
    }
  }
  const nodes: WorkspaceTreeNode[] = [];
  let totalFiles = 0;
  let truncated = false;

  const walk = (absoluteDir: string, depth: number): WorkspaceTreeNode[] => {
    let names: string[];
    try {
      names = readdirSync(absoluteDir).sort((a, b) => a.localeCompare(b));
    } catch {
      return [];
    }
    const collected: WorkspaceTreeNode[] = [];
    for (const name of names) {
      if (IGNORED_NAMES.has(name)) continue;
      if (totalFiles >= maxFiles) {
        truncated = true;
        break;
      }
      const absolute = join(absoluteDir, name);
      let directory = false;
      try {
        directory = statSync(absolute).isDirectory();
      } catch {
        continue;
      }
      const relativePath = relative(root, absolute);
      totalFiles += 1;
      const children = directory ? walk(absolute, depth + 1) : [];
      collected.push({
        name,
        relativePath,
        directory,
        badge: badgeForPath(relativePath, badges),
        depth,
        children,
      });
    }
    return collected;
  };

  nodes.push(...walk(root, 0));
  return { root, nodes, totalFiles, truncated };
}

export function flattenWorkspaceTree(nodes: readonly WorkspaceTreeNode[]): WorkspaceTreeNode[] {
  const flat: WorkspaceTreeNode[] = [];
  const visit = (entries: readonly WorkspaceTreeNode[]): void => {
    for (const entry of entries) {
      flat.push(entry);
      if (entry.children.length > 0) visit(entry.children);
    }
  };
  visit(nodes);
  return flat;
}

function isFuzzySubsequence(query: string, target: string): boolean {
  let index = 0;
  for (let i = 0; i < target.length && index < query.length; i += 1) {
    if (target[i] === query[index]) index += 1;
  }
  return index === query.length;
}

export function filterWorkspaceTreeByQuery(
  flat: readonly WorkspaceTreeNode[],
  rawQuery: string,
): WorkspaceTreeNode[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return [...flat];
  return flat.filter((node) => {
    const name = node.name.toLowerCase();
    const path = node.relativePath.toLowerCase();
    return name.includes(query) || path.includes(query) || isFuzzySubsequence(query, path);
  });
}

export function renderWorkspaceTree(snapshot: WorkspaceTreeSnapshot, selectedIndex: number): string {
  const flat = flattenWorkspaceTree(snapshot.nodes);
  const lines = flat.map((node, index) => {
    const marker = index === selectedIndex ? '▶' : ' ';
    const indent = '  '.repeat(node.depth);
    const icon = node.directory ? '▸' : '·';
    const badge = node.badge === ' ' ? ' ' : node.badge;
    return `${marker} ${indent}${icon} ${node.name} ${badge}`.trimEnd();
  });
  if (snapshot.truncated) lines.push(`… truncated at ${snapshot.totalFiles} entries`);
  if (lines.length === 0) lines.push('(empty workspace)');
  return lines.join('\n');
}
