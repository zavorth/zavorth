declare function loginShellExecutable(env?: any, platform?: NodeJS.Platform): any;
declare function extractSentinelPath(stdout: any): string;
declare function mergeLoginShellPath(loginPath: any, currentPath: any, { delimiter }?: any): string;
declare function captureLoginShellPath({ env, platform, execFileFn, timeoutMs }?: any): Promise<string>;
declare function applyLoginShellPath({ env, platform, execFileFn, timeoutMs }?: any): Promise<{
    applied: boolean;
    reason: string;
    path?: undefined;
} | {
    applied: boolean;
    reason: string;
    path: string;
} | {
    applied: boolean;
    path: string;
    reason?: undefined;
}>;
declare function ensureLoginShellPath(options?: any): Promise<any>;
declare function resetLoginShellPathForTests(): void;
export { applyLoginShellPath, captureLoginShellPath, ensureLoginShellPath, extractSentinelPath, loginShellExecutable, mergeLoginShellPath, resetLoginShellPathForTests };
