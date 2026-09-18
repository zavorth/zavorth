/** True when `dir` lives inside a packaged app bundle / install tree. */
declare function isPackagedInstallPath(dir: any, { installRoots, isPackaged }: {
    installRoots: string[];
    isPackaged: boolean;
}): boolean;
export { isPackagedInstallPath };
