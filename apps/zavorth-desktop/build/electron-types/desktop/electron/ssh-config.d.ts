/**
 * ssh-config.ts
 *
 * Pure, electron-free helpers for reading the user's OpenSSH client config:
 * `Host` aliases for the settings UI's suggestions, `Include` traversal
 * (read-only), and `ssh -G` output parsing. No `import 'electron'` so it's
 * unit-testable without Electron; main.ts wires the fs + `ssh -G` exec in.
 */
declare function parseSshConfigHosts(text: any): string[];
declare function parseSshConfigIncludes(text: any): string[];
declare function collectSshConfigHosts(rootPath?: string, deps?: any): string[];
declare function parseSshGOutput(text: any): {
    hostname: string | null;
    user: string | null;
    port: number | null;
    identityFile: string | null;
};
export { collectSshConfigHosts, parseSshConfigHosts, parseSshConfigIncludes, parseSshGOutput };
