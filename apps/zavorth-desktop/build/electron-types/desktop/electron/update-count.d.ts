declare function shouldCountCommits({ isShallow }: {
    isShallow: any;
}): boolean;
declare function resolveBehindCount({ countStr, currentSha, targetSha, isShallow, targetIsAncestorOfHead }: {
    countStr: any;
    currentSha: any;
    targetSha: any;
    isShallow: any;
    targetIsAncestorOfHead?: boolean;
}): number;
declare function resolveCommitLogSelection({ branch, isShallow }: {
    branch: any;
    isShallow: any;
}): {
    limit: number;
    revision: string;
};
declare function compareApiUrl({ currentSha, originUrl, targetSha }: {
    currentSha: any;
    originUrl: any;
    targetSha: any;
}): string;
declare function parseCompareBehindCount(payload: any): number;
export { compareApiUrl, parseCompareBehindCount, resolveBehindCount, resolveCommitLogSelection, shouldCountCommits };
