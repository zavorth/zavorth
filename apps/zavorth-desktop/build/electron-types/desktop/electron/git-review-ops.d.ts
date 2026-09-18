declare const REVIEW_FILE_CAP = 2000;
declare function gitFor(cwd: any, gitBin: any): import("simple-git").SimpleGit;
declare function resolveRenamePath(raw: any): string;
declare function branchBase(git: any): Promise<any>;
declare function reviewList(repoPath: any, scope: any, baseRef: any, gitBin: any): Promise<{
    files: {
        path: string;
        added: number;
        removed: number;
        status: string;
        staged: boolean;
    }[];
    base: any;
} | {
    files: {
        path: string;
        added: any;
        removed: any;
        status: any;
        staged: boolean;
    }[];
    base: any;
}>;
declare function reviewDiff(repoPath: any, filePath: any, scope: any, baseRef: any, staged: any, gitBin: any): Promise<unknown>;
declare function fileDiffVsHead(repoPath: any, filePath: any, gitBin: any): Promise<unknown>;
declare function reviewStage(repoPath: any, filePath: any, gitBin: any): Promise<{
    ok: boolean;
}>;
declare function reviewUnstage(repoPath: any, filePath: any, gitBin: any): Promise<{
    ok: boolean;
}>;
declare function reviewRevert(repoPath: any, filePath: any, gitBin: any): Promise<{
    ok: boolean;
}>;
declare function reviewRevParse(repoPath: any, ref: any, gitBin: any): Promise<string>;
declare function reviewCommit(repoPath: any, message: any, push: any, gitBin: any): Promise<{
    ok: boolean;
}>;
declare function reviewCommitContext(repoPath: any, gitBin: any): Promise<{
    diff: string;
    recent: string;
}>;
declare function reviewPush(repoPath: any, gitBin: any): Promise<{
    ok: boolean;
}>;
declare function reviewShipInfo(repoPath: any, ghBin: any): Promise<{
    ghReady: boolean;
    pr: {
        url: any;
        state: any;
        number: any;
    };
}>;
declare function reviewFetchPrComment(repoPath: any, ghBin: any, url: any): Promise<{
    author: string;
    body: string;
    diffHunk: string;
    kind: string;
    line: any;
    path: string;
    prNumber: number;
    startLine: any;
    url: string;
}>;
declare function reviewPrList(repoPath: any, ghBin: any, branches: any, numbers: any): Promise<{
    ghReady: boolean;
    prs: any[];
}>;
declare function reviewCreatePr(repoPath: any, gitBin: any, ghBin: any): Promise<{
    url: string;
}>;
declare function repoStatus(repoPath: any, gitBin: any): Promise<{
    branch: any;
    defaultBranch: any;
    detached: any;
    ahead: any;
    behind: any;
    staged: any;
    unstaged: any;
    untracked: any;
    conflicted: any;
    changed: any;
    added: number;
    removed: number;
    files: any;
}>;
export { branchBase, fileDiffVsHead, gitFor, repoStatus, resolveRenamePath, REVIEW_FILE_CAP, reviewCommit, reviewCommitContext, reviewCreatePr, reviewDiff, reviewFetchPrComment, reviewList, reviewPrList, reviewPush, reviewRevert, reviewRevParse, reviewShipInfo, reviewStage, reviewUnstage };
