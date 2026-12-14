/**
 * Launching the Zavorth TUI in the user's OWN terminal emulator.
 *
 * This is deliberately NOT the in-app terminal pane: the point is to hand
 * a session to the terminal the user already lives in, running
 * `zavorth --tui --resume <id>` there. Two problems are solved here:
 *
 * 1. WHAT to run — the command and its environment are absolute, carried
 *    verbatim into a small launcher script instead of a nested `-e` quote
 *    every emulator parses differently.
 * 2. WHERE to run it — macOS `open` (LaunchServices picks the bound app),
 *    Windows Terminal else `cmd start`, Linux ladder led by
 *    `x-terminal-emulator` (the user's configured choice).
 *
 * Everything here is pure; side effects (writing the script, spawning)
 * live with the caller. Wiring needs a Zavorth-TUI backend resolver seam
 * the new desktop does not expose yet — this module is ported and tested
 * ahead of that seam, with no consumer claiming otherwise.
 */

/** Argv for resuming a session in the TUI, profile-pinned when known. */
export function tuiResumeArgs(sessionId: string, profile?: string): readonly string[] {
  const head = profile ? ['--profile', profile] : [];
  return [...head, '--tui', '--resume', sessionId];
}

/** Single-quote a value for /bin/sh (the POSIX launcher script). */
export function posixQuote(value: string): string {
  return `'${String(value ?? '').replaceAll("'", `'\\''`)}'`;
}

/** Quote a value for a cmd.exe script line. */
export function windowsQuote(value: string): string {
  return `"${String(value ?? '').replaceAll('"', '""')}"`;
}

/**
 * The environment the launcher script exports. PATH is deliberately
 * dropped: the script runs inside a login shell that already has the
 * user's PATH, and the command is invoked by absolute path.
 */
export function terminalScriptEnv(
  backendEnv: Record<string, string | undefined> = {},
  zavorthHome?: string,
): Record<string, string> {
  const out: Record<string, string> = {};

  for (const [key, value] of Object.entries(backendEnv)) {
    if (key.toUpperCase() === 'PATH' || value === undefined || value === '') {
      continue;
    }
    out[key] = value;
  }

  if (zavorthHome) {
    out.ZAVORTH_HOME = zavorthHome;
  }

  return out;
}

export interface TerminalScriptSpec {
  readonly command: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env?: Record<string, string>;
  readonly platform?: NodeJS.Platform;
}

/** Launcher script contents; `exec` on POSIX so the window belongs to the TUI. */
export function buildTerminalScript(spec: TerminalScriptSpec): string {
  const { command, args, cwd, env = {}, platform = process.platform } = spec;
  const entries = Object.entries(env);

  if (platform === 'win32') {
    return [
      '@echo off',
      `cd /d ${windowsQuote(cwd)}`,
      ...entries.map(([key, value]) => `set ${windowsQuote(`${key}=${value}`)}`),
      [command, ...args].map(windowsQuote).join(' '),
      '',
    ].join('\r\n');
  }

  return [
    '#!/bin/sh',
    `cd ${posixQuote(cwd)} || exit 1`,
    ...entries.map(([key, value]) => `export ${key}=${posixQuote(value)}`),
    `exec ${[command, ...args].map(posixQuote).join(' ')}`,
    '',
  ].join('\n');
}

export function terminalScriptExtension(platform: NodeJS.Platform = process.platform): string {
  if (platform === 'win32') {
    return '.cmd';
  }
  return platform === 'darwin' ? '.command' : '.sh';
}

// Linux emulators in resolution order, with the flag preceding a program.
const LINUX_TERMINALS: ReadonlyArray<{ command: string; flag: string }> = [
  { command: 'x-terminal-emulator', flag: '-e' },
  { command: 'gnome-terminal', flag: '--' },
  { command: 'konsole', flag: '-e' },
  { command: 'xfce4-terminal', flag: '-x' },
  { command: 'tilix', flag: '-e' },
  { command: 'kitty', flag: '' },
  { command: 'alacritty', flag: '-e' },
  { command: 'wezterm', flag: '-e' },
  { command: 'foot', flag: '' },
  { command: 'xterm', flag: '-e' },
];

export interface TerminalLaunchOptions {
  readonly scriptPath: string;
  readonly findOnPath: (command: string) => string | null;
  readonly platform?: NodeJS.Platform;
}

/** Resolve argv opening `scriptPath` in a terminal, or null when none exists. */
export function resolveTerminalLaunch(options: TerminalLaunchOptions): { command: string; args: string[] } | null {
  const { scriptPath, findOnPath, platform = process.platform } = options;

  if (platform === 'darwin') {
    return { command: 'open', args: [scriptPath] };
  }

  if (platform === 'win32') {
    const windowsTerminal = findOnPath('wt.exe');

    if (windowsTerminal) {
      return { command: windowsTerminal, args: ['cmd.exe', '/k', scriptPath] };
    }

    return { command: 'cmd.exe', args: ['/c', 'start', '', 'cmd.exe', '/k', scriptPath] };
  }

  for (const { command, flag } of LINUX_TERMINALS) {
    const resolved = findOnPath(command);

    if (resolved) {
      return { command: resolved, args: [...(flag ? [flag] : []), '/bin/sh', scriptPath] };
    }
  }

  return null;
}
