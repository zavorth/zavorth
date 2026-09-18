declare function parseWorktrees(out: any): any[];
declare function listWorktrees(repoPath: any, gitBin: any): Promise<{
    path: any;
    branch: any;
    isMain: boolean;
    detached: any;
    locked: any;
}[]>;
declare function sanitizeBranch(name: any): string;
declare function ensureGitRepo(gitBin: any, dir: any): Promise<void>;
declare function addWorktree(repoPath: any, options: any, gitBin: any): Promise<{
    path: any;
    branch: string;
    repoRoot: any;
}>;
declare function removeWorktree(repoPath: any, worktreePath: any, options: any, gitBin: any): Promise<{
    removed: string;
}>;
declare function listBranches(repoPath: any, gitBin: any): Promise<{
    name: string;
    checkedOut: boolean;
    isDefault: boolean;
    isRemote: boolean;
    worktreePath: any;
}[]>;
declare function switchBranch(repoPath: any, branch: any, gitBin: any): Promise<{
    branch: string;
}>;
declare function listBaseBranches(repoPath: any, gitBin: any): Promise<{
    name: string;
    isRemote: boolean;
    isDefault: boolean;
}[]>;
export { addWorktree, ensureGitRepo, listBaseBranches, listBranches, listWorktrees, parseWorktrees, removeWorktree, sanitizeBranch, switchBranch };
