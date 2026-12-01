import type { ProjectRecord } from '../../../electron/bridge/IpcContracts.js';
import type { WorkspaceProject } from './types.js';

/**
 * Maps the host's project records into the renderer's workspace vocabulary.
 *
 * The list crosses a boundary: it comes from a JSON file the operator may edit
 * by hand. A record that does not prove an absolute directory is dropped
 * instead of being repaired into something plausible — a project the shell
 * cannot open is worse than a project the shell does not list.
 */
const WINDOWS_DRIVE = /^[a-zA-Z]:[\\/]/;
const UNC_PATH = /^\\\\[^\\]/;
const POSIX_ROOT = /^\/(?!\/)/;

export function isAbsoluteWorkspacePath(candidate: string): boolean {
  return WINDOWS_DRIVE.test(candidate) || UNC_PATH.test(candidate) || POSIX_ROOT.test(candidate);
}

/**
 * A path identity for comparisons only.
 *
 * The shell never writes this value anywhere: it exists so the same directory
 * spelled with different slashes or casing is not listed twice.
 */
export function normalizeWorkspacePath(candidate: string): string {
  return candidate.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

export function mapProjectRecord(record: unknown): WorkspaceProject | null {
  if (typeof record !== 'object' || record === null || Array.isArray(record)) {
    return null;
  }

  const candidate = record as Partial<ProjectRecord>;
  const id = typeof candidate.id === 'string' ? candidate.id.trim() : '';
  const name = typeof candidate.name === 'string' ? candidate.name.trim() : '';
  const projectPath = typeof candidate.path === 'string' ? candidate.path.trim() : '';
  const createdAt = candidate.createdAt;

  if (!id || !name || !projectPath) return null;
  if (!isAbsoluteWorkspacePath(projectPath)) return null;
  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt)) return null;

  return { id, name, path: projectPath, createdAt };
}

export function mapProjectRecords(records: unknown): readonly WorkspaceProject[] {
  if (!Array.isArray(records)) return [];

  const seenPaths = new Set<string>();
  const projects: WorkspaceProject[] = [];

  for (const record of records) {
    const project = mapProjectRecord(record);
    if (!project) continue;

    const pathKey = normalizeWorkspacePath(project.path);
    if (seenPaths.has(pathKey)) continue;

    seenPaths.add(pathKey);
    projects.push(project);
  }

  return projects;
}
