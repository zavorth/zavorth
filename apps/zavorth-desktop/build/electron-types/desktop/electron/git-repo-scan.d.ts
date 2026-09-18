export interface RepoScanOptions {
    maxDepth?: number;
    enabled?: boolean;
    excludePaths?: string[];
    platform?: NodeJS.Platform;
}
export interface RepoScanPathOptions {
    homeDir?: string;
    platform?: NodeJS.Platform;
}
interface NormalizedScanPath {
    key: string;
    value: string;
}
export declare function normalizeRepoScanPath(rawPath: string, options?: RepoScanPathOptions): NormalizedScanPath | null;
export declare function repoScanPathIsWithin(candidate: string, parent: string, options?: RepoScanPathOptions): boolean;
/**
 * Scan roots for Git repositories. An empty root list preserves the historical
 * home-directory scan. Disabled discovery returns before resolving home or
 * reading the filesystem.
 */
export declare function scanGitRepos(roots: string[], options?: RepoScanOptions): Promise<{
    root: string;
    label: string;
}[]>;
export {};
