/** Select the profile used by legacy callers that cannot pass one explicitly. */
export declare function setActiveGatewayProfile(profile?: null | string): void;
/** Record whether paths returned by one profile belong to this host's WSL. */
export declare function setWslBridgeProfileState(profile: null | string, active: boolean): void;
/** Backward-compatible toggle: update only the current fallback profile. */
export declare function setWslBridgeActive(active: boolean): void;
export declare function isWslBridgeActive(profile?: null | string): boolean;
/**
 * Pick the default distro from `wsl.exe -l -q` output.
 *
 * `wsl.exe` emits UTF-16LE without a BOM unless `WSL_UTF8=1` (WSL >= 0.64), so
 * older builds leave NUL bytes between characters even when we ask for utf8 —
 * strip them defensively before splitting. The default distro is the first
 * (`*`-marked, decoration removed by `-q`) entry. See microsoft/WSL#4607.
 */
export declare function parseDefaultDistro(raw: string): null | string;
/** Default WSL distro name (cached). Falls back to `Ubuntu`. */
export declare function resolveDefaultWslDistro(): string;
/**
 * A WSL/POSIX path → a path the Windows host can open: `/mnt/c/...` → `C:\...`
 * (drvfs mount), any other absolute POSIX path → `\\wsl.localhost\<distro>\...`.
 * Non-absolute or already-Windows paths pass through.
 */
export declare function wslPosixToWindowsAccessible(posixPath: string, distro?: string): string;
/** Native folder dialog `defaultPath`: open a WSL cwd in the Windows picker. */
export declare function resolvePickerDefaultPath(defaultPath: string | undefined, distro?: string, profile?: null | string): string | undefined;
/** fs read path: on Windows, make a WSL cwd readable via its UNC / drive form. */
export declare function resolveLocalReadPath(dirPath: string, distro?: string, profile?: null | string): string;
