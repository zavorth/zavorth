declare const POSIX_SANE_PATH_ENTRIES: readonly string[];
declare function delimiterForPlatform(platform?: NodeJS.Platform): ":" | ";";
declare function pathEnvKey(env?: NodeJS.ProcessEnv, platform?: NodeJS.Platform): string;
declare function appendUniquePathEntries(entries: any, { delimiter }?: {
    delimiter?: ":" | ";";
}): string;
/**
 * Hermes-managed Node.js directories, in preferred lookup order.
 *
 * There are two on-disk layouts. `scripts/install.ps1` unpacks portable Node
 * straight into `%LOCALAPPDATA%\hermes\node` (node.exe at the root, no `bin\`);
 * `scripts/install.sh` and the node-bootstrap helper use the POSIX
 * `$HERMES_HOME/node/bin`. Emit BOTH on every platform so mixed and migrated
 * installs resolve, leading with the layout native to the current platform.
 *
 * This is the single source of truth for the ordering rule on the Node side —
 * `main.ts` imports it rather than keeping its own copy. Mirrors
 * `iter_hermes_node_dirs()` in hermes_constants.py, which the Electron main
 * process cannot import.
 */
declare function hermesManagedNodePathEntries(hermesHome: any, { platform, pathModule }?: any): any[];
declare function buildDesktopBackendPath({ hermesHome, venvRoot, currentPath, platform, pathModule }?: any): string;
declare function normalizeHermesHomeRoot(hermesHome: any, { pathModule }?: any): any;
declare function buildDesktopBackendEnv({ hermesHome, pythonPathEntries, venvRoot, currentEnv, platform, pathModule }?: any): {
    [x: string]: any;
    PYTHONPATH: string;
    PYTHONUTF8: any;
};
export { appendUniquePathEntries, buildDesktopBackendEnv, buildDesktopBackendPath, delimiterForPlatform, hermesManagedNodePathEntries, normalizeHermesHomeRoot, pathEnvKey, POSIX_SANE_PATH_ENTRIES };
