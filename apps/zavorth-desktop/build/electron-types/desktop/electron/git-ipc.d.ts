export interface GitIpcDeps {
    resolveGitBinary: () => string;
    resolveGhBinary: () => string;
}
export declare function registerGitIpc({ resolveGitBinary, resolveGhBinary }: GitIpcDeps): void;
