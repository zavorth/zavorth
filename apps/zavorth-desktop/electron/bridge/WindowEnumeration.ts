/**
 * OS window enumeration provider for the HUD game-overlay watch.
 *
 * Front-to-back window list (metadata only: app, bounds, pid — never
 * pixels) via the `get-windows` package, loaded lazily because it is an
 * optional native dependency: a missing/broken binding is a normal state
 * on some targets, so enumeration then fails with a named reason instead
 * of crashing the watcher (the watch gives up after two failures).
 *
 * Load order mirrors the legacy desktop: the staged copy beside the app
 * (`node_modules/get-windows`, shipped by package-desktop) first — its
 * helper binary path derives from its own module URL, so it must be a
 * real filesystem path — then a normal `get-windows` resolution. Both
 * specifiers are redirected out of `app.asar` when packaged inside one.
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import type { EnumeratedWindow } from './HudGameOverlay.js';
import { readHyprlandWindows } from './HyprlandSocket.js';

export interface RawGetWindowsWindow {
  readonly bounds?: { readonly height?: number; readonly width?: number; readonly x?: number; readonly y?: number };
  readonly id?: number;
  readonly owner?: { readonly name?: string; readonly processId?: number };
  readonly title?: string;
}

export interface GetWindowsModuleLike {
  openWindows: (options?: { accessibilityPermission?: boolean; screenRecordingPermission?: boolean }) => Promise<unknown>;
}

export interface WindowEnumerationDeps {
  /** Electron app path (`app.getAppPath()`), for the staged copy lookup. */
  readonly getAppPath: () => string;
  readonly platform?: NodeJS.Platform;
  readonly env?: NodeJS.ProcessEnv;
  readonly selfPid?: number;
  readonly fileExists?: (candidate: string) => boolean;
  /** Test seam: replaces the real module load. */
  readonly loadModule?: () => Promise<GetWindowsModuleLike>;
}

/**
 * Redirect a resolved module specifier out of `app.asar` so its files
 * exist on the real filesystem. No-op in dev/loose layouts (the segment
 * only appears in a packaged asar).
 */
export const resolveOutsideAsar = (specifier: string): string =>
  specifier.replace(/app\.asar(?=$|[\\/])/, 'app.asar.unpacked');

let cachedModule: Promise<GetWindowsModuleLike> | null = null;

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error ?? 'unknown error');
}

async function loadGetWindows(deps: WindowEnumerationDeps): Promise<GetWindowsModuleLike> {
  if (deps.loadModule) {
    return deps.loadModule();
  }

  cachedModule ??= (async () => {
    const fileExists = deps.fileExists ?? ((candidate: string) => fs.existsSync(candidate));
    const staged = resolveOutsideAsar(path.join(deps.getAppPath(), 'node_modules', 'get-windows', 'index.js'));
    let stagedError = 'not staged beside the app';

    if (fileExists(staged)) {
      try {
        return (await import(pathToFileURL(staged).href)) as GetWindowsModuleLike;
      } catch (error) {
        stagedError = describeError(error);
      }
    }

    try {
      return (await import(resolveOutsideAsar(import.meta.resolve('get-windows')))) as GetWindowsModuleLike;
    } catch (error) {
      throw new Error(
        `the get-windows module could not be loaded (staged copy: ${stagedError}; node_modules copy: ${describeError(error)})`,
      );
    }
  })();

  return cachedModule;
}

/**
 * Every window the OS enumerator can see, front-to-back, mapped to the
 * HUD watch's shape — or a thrown Error naming why it could not look
 * (module missing, enumerator threw, answer was not a list).
 */
export async function enumerateWindows(deps: WindowEnumerationDeps): Promise<readonly EnumeratedWindow[]> {
  const platform = deps.platform ?? process.platform;

  // On Hyprland/Wayland the compositor socket is the only honest source;
  // get-windows shells out to xprop/xwininfo, which Wayland withholds.
  // Loaded only when no test module was injected.
  if (platform === 'linux' && !deps.loadModule && (deps.env ?? process.env).HYPRLAND_INSTANCE_SIGNATURE) {
    const hyprlandWindows = await readHyprlandWindows(deps.selfPid ?? process.pid, deps.env ?? process.env);
    if (hyprlandWindows) {
      return hyprlandWindows;
    }
  }

  const getWindows = await loadGetWindows(deps);

  let raw: unknown;

  try {
    raw = await getWindows.openWindows(
      platform === 'darwin'
        ? { accessibilityPermission: false, screenRecordingPermission: false }
        : undefined,
    );
  } catch (error) {
    throw new Error(`the window enumerator failed: ${describeError(error)}`);
  }

  if (!Array.isArray(raw)) {
    throw new Error('the window enumerator returned no window list');
  }

  // get-windows documents front-to-back on macOS/Windows; its Linux
  // backend iterates bottom-to-top, so reverse to match.
  const ordered = platform === 'linux' ? [...raw].reverse() : raw;

  return ordered.map((candidate) => {
    const win = candidate as RawGetWindowsWindow;
    return {
      appName: win.owner?.name ?? '',
      pid: win.owner?.processId,
      bounds: {
        x: win.bounds?.x ?? 0,
        y: win.bounds?.y ?? 0,
        width: win.bounds?.width ?? 0,
        height: win.bounds?.height ?? 0,
      },
    };
  });
}
