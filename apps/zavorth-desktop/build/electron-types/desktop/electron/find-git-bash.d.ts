export interface GitBashOptions {
    isWindows: boolean;
    env: Record<string, string | undefined>;
    fileExists: (filePath: string) => boolean;
    findOnPath?: (command: string) => string | null;
}
/**
 * Locate bash.exe on Windows.
 * Resolution order (first match wins):
 *   1. HERMES_GIT_BASH_PATH env var override
 *   2. PortableGit under %LOCALAPPDATA%\hermes\git\ (install.ps1)
 *   3. Standard Git for Windows install locations
 *   4. %LOCALAPPDATA%\Programs\Git\ (user-scoped)
 *   5. bash on PATH
 */
export declare function findGitBash(opts: GitBashOptions): string | null;
