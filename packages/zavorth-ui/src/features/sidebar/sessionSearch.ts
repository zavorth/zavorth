import type { SessionSummary } from './types';

/**
 * Folds a value for sidebar search: case-insensitive, accent-insensitive and
 * separator-insensitive, so "Ação", "acao" and "a-ção" all meet, and an
 * underscore or dot in an id never hides a plain fragment.
 */
function foldSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-_.]+/g, ' ');
}

/**
 * The session fields the sidebar searches, same set the legacy desktop used:
 * durable id, title, last-message preview, workspace/cwd, branch, repo, model
 * and source. A blank query matches every row.
 */
export function sessionMatchesSearch(session: SessionSummary, query: string): boolean {
  const needle = foldSearchText(query.trim());
  if (!needle) return true;

  return [
    session.id,
    session.title,
    session.preview ?? '',
    session.cwd ?? '',
    session.worktreeBranch ?? '',
    session.repoName ?? '',
    session.projectName ?? '',
    session.modelId ?? '',
    session.source ?? '',
  ].some((value) => foldSearchText(value).includes(needle));
}
