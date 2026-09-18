/**
 * Probe and install desktop runtime plugins from Git repositories.
 * Pure helpers are exported for unit tests; IPC handlers in main.ts call the
 * async entry points with a resolved git binary.
 */
export interface ResolvedGitUrl {
    gitUrl: string;
    subdir: string | null;
}
export interface PluginComponentDetection {
    agent: boolean;
    desktop: boolean;
    agentName: string | null;
    desktopName: string | null;
    desktopSourceSubdir: string | null;
}
export interface PluginProbeResult {
    ok: boolean;
    agent: boolean;
    desktop: boolean;
    agentName?: string | null;
    desktopName?: string | null;
    warnings: string[];
    insecure: boolean;
    error?: string;
}
export interface DesktopPluginInstallResult {
    ok: boolean;
    pluginName?: string;
    path?: string;
    error?: string;
}
export declare function resolvePluginGitUrl(identifier: string): ResolvedGitUrl;
export declare function repoNameFromUrl(url: string): string;
/** Stable on-disk folder for a desktop plugin. Never the clone temp dir or a generic `desktop/` folder. */
export declare function desktopPluginFolderName(gitUrl: string, subdir: string | null): string;
export declare function resolveSubdirWithin(cloneRoot: string, subdir: string): string;
export declare function findDesktopEntry(pluginRoot: string): {
    entryFile: string;
    sourceSubdir: string;
} | null;
export declare function detectPluginComponents(pluginRoot: string): Promise<PluginComponentDetection>;
export declare function probePluginRepo(gitBin: string, identifier: string): Promise<PluginProbeResult>;
export declare function installDesktopPluginFromGit(gitBin: string, identifier: string, desktopPluginsRoot: string, force?: boolean): Promise<DesktopPluginInstallResult>;
/** Resolve git binary via execFile which path on unix; caller passes Windows-resolved path. */
export declare function runGitVersion(gitBin: string): Promise<boolean>;
