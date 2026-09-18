export interface FsIpcDeps {
    hermesHome: string;
    readActiveDesktopProfile: () => null | string;
    expandUserPath: (value: string) => string;
    resolveRequestedPathForIpc: (value: string, options: {
        purpose: string;
    }) => string;
    directoryExists: (value: string) => boolean;
    resolveGitBinary: () => string;
}
export declare function registerFsIpc({ hermesHome, readActiveDesktopProfile, expandUserPath, resolveRequestedPathForIpc, directoryExists, resolveGitBinary }: FsIpcDeps): void;
