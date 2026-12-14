/**
 * Branch picker view for the composer: which branches can be switched to, how
 * they are named, and how a row's role reads.
 *
 * The host listing includes remote refs that `git switch <name>` cannot take
 * directly (they need a local tracking branch), so the picker only offers local
 * branches. Ordering is stable: the current checkout first, then the host's
 * most-recently-committed order. Everything here is pure so the popover and the
 * tests agree on the exact list a click would act on.
 */

import type { WorkspaceGitBranchInfo } from '../contracts/IpcContracts.js';

export type RepoBranchRole = 'current' | 'worktree' | 'switchable';

/** A branch already checked out in another worktree cannot be switched here. */
export function repoBranchRole(
  branch: WorkspaceGitBranchInfo,
  currentBranch: string | null,
): RepoBranchRole {
  if (currentBranch && branch.name === currentBranch) return 'current';
  return branch.checkedOut ? 'worktree' : 'switchable';
}

export function localRepoBranches(
  branches: readonly WorkspaceGitBranchInfo[],
): readonly WorkspaceGitBranchInfo[] {
  return branches.filter((branch) => !branch.isRemote);
}

/** Current checkout first; the remaining local branches keep the host order. */
export function orderRepoBranches(
  branches: readonly WorkspaceGitBranchInfo[],
  currentBranch: string | null,
): readonly WorkspaceGitBranchInfo[] {
  if (!currentBranch) return branches;
  const current = branches.filter((branch) => branch.name === currentBranch);
  if (current.length === 0) return branches;
  return [...current, ...branches.filter((branch) => branch.name !== currentBranch)];
}

/** Local branches matching a case-insensitive name query, current first. */
export function filterRepoBranches(
  branches: readonly WorkspaceGitBranchInfo[],
  query: string,
  currentBranch: string | null,
): readonly WorkspaceGitBranchInfo[] {
  const needle = query.trim().toLowerCase();
  const locals = localRepoBranches(branches).filter(
    (branch) => !needle || branch.name.toLowerCase().includes(needle),
  );
  return orderRepoBranches(locals, currentBranch);
}
