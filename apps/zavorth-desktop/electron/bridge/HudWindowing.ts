/**
 * HUD windowing profile — one object for every operation that used to
 * special-case OS / Ozone / compositor (Hermes pattern).
 *
 * The Ozone backend (not the login session) is the normalizer: Electron
 * prefers a native Wayland surface on a Wayland session, so `setBounds`
 * position is a no-op there. macOS and Windows keep client placement.
 * Callers ask the profile; they do not re-derive "linux && wayland".
 */

export type HudOzoneBackend = 'wayland' | 'x11';
export type HudWindowingBackend = 'cocoa' | 'win32' | HudOzoneBackend;
export type HudInput = 'click-through' | 'solid';
export type HudMove = 'native-drag' | 'renderer';

export interface HudWindowing {
  readonly backend: HudWindowingBackend;
  /** Whether the window may ignore the mouse (restore is known to work). */
  readonly ignoreMouse: boolean;
  readonly input: HudInput;
  readonly move: HudMove;
  /** Client can set global x/y. Native Wayland cannot. */
  readonly clientPlacement: boolean;
  /** Immediate Ctrl+primary-button grab (X11 renderer drag). */
  readonly controlDrag: boolean;
  /** Temporary all-workspaces during a renderer grab (X11/KWin). */
  readonly workspaceTransfer: boolean;
  /** Main must poll the cursor; `{ forward: true }` is unavailable. */
  readonly cursorFeed: boolean;
}

function requestedOzonePlatform(env: NodeJS.ProcessEnv, argv: readonly string[]): string | null {
  let explicit: string | null = null;
  let hint: string | null = null;

  for (const arg of argv) {
    const match = /^--ozone-platform(-hint)?=(.+)$/.exec(arg);

    if (!match) {
      continue;
    }

    if (match[1]) {
      hint = match[2]?.toLowerCase() ?? null;
    } else {
      explicit = match[2]?.toLowerCase() ?? null;
    }
  }

  return explicit ?? hint ?? env.ELECTRON_OZONE_PLATFORM_HINT?.toLowerCase() ?? null;
}

function sessionIsWayland(env: NodeJS.ProcessEnv): boolean {
  return env.XDG_SESSION_TYPE === 'wayland' || (Boolean(env.WAYLAND_DISPLAY) && !env.DISPLAY);
}

/**
 * The Ozone platform Electron will actually use on Linux. Unset/`auto`
 * follows the session; an explicit x11/wayland wins.
 */
export function linuxOzoneBackend(env: NodeJS.ProcessEnv, argv: readonly string[]): HudOzoneBackend {
  const requested = requestedOzonePlatform(env, argv);

  if (requested === 'x11') {
    return 'x11';
  }

  if (requested === 'wayland') {
    return 'wayland';
  }

  return sessionIsWayland(env) ? 'wayland' : 'x11';
}

function desktopWindowing(backend: 'cocoa' | 'win32'): HudWindowing {
  return {
    backend,
    ignoreMouse: true,
    input: 'click-through',
    move: 'renderer',
    clientPlacement: true,
    controlDrag: false,
    workspaceTransfer: false,
    cursorFeed: false,
  };
}

/** Resolve the windowing profile for this process (defaults: real platform/env/argv). */
export function resolveHudWindowing(
  platform: string = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  argv: readonly string[] = process.argv,
): HudWindowing {
  if (platform === 'darwin') {
    return desktopWindowing('cocoa');
  }

  if (platform === 'win32') {
    return desktopWindowing('win32');
  }

  const backend = linuxOzoneBackend(env, argv);
  const wayland = backend === 'wayland';

  return {
    backend,
    ignoreMouse: wayland,
    input: wayland ? 'click-through' : 'solid',
    move: wayland ? 'native-drag' : 'renderer',
    clientPlacement: !wayland,
    controlDrag: !wayland,
    workspaceTransfer: !wayland,
    cursorFeed: wayland,
  };
}
