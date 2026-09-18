/** Argv for resuming a session in the TUI, profile-pinned when we know it. */
export declare function tuiResumeArgs(sessionId: string, profile?: string): string[];
/** Single-quote a value for /bin/sh (the POSIX launcher script). */
export declare function posixQuote(value: string): string;
/** Quote a value for a cmd.exe script line. */
export declare function windowsQuote(value: string): string;
/**
 * The environment the launcher script exports.
 *
 * PATH is deliberately dropped: the script runs inside a login shell that
 * already has the user's own PATH, and the desktop's PATH (assembled for a
 * headless child) is the wrong answer for an interactive terminal. The Hermes
 * command is invoked by absolute path, so nothing here depends on PATH.
 */
export declare function terminalScriptEnv(backendEnv?: Record<string, string | undefined>, hermesHome?: string): Record<string, string>;
export interface TerminalScriptSpec {
    command: string;
    args: string[];
    cwd: string;
    env?: Record<string, string>;
    platform?: NodeJS.Platform;
}
/**
 * The launcher script contents. `exec` on POSIX so the terminal window belongs
 * to the TUI itself rather than an idle shell wrapping it.
 */
export declare function buildTerminalScript({ command, args, cwd, env, platform }: TerminalScriptSpec): string;
export declare function terminalScriptExtension(platform?: NodeJS.Platform): string;
export interface TerminalLaunchOptions {
    scriptPath: string;
    findOnPath: (command: string) => null | string;
    platform?: NodeJS.Platform;
}
/**
 * Resolve the argv that opens `scriptPath` in a terminal window, or null when
 * no terminal emulator could be found (Linux boxes with none installed).
 */
export declare function resolveTerminalLaunch({ scriptPath, findOnPath, platform }: TerminalLaunchOptions): {
    command: string;
    args: string[];
} | null;
