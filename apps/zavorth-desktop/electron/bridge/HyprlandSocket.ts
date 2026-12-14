/**
 * Hyprland command-socket transport (Hermes pattern).
 *
 * One-shot plain-text request/response over
 * `$XDG_RUNTIME_DIR/hypr/$HYPRLAND_INSTANCE_SIGNATURE/.socket.sock`
 * (fallback `/run/user/<uid>/hypr/...`). The socket is always destroyed;
 * a 1s timeout or any error answers null ("no answer"), never throws.
 * No signature in the environment means "not Hyprland" — every caller
 * then no-ops honestly (Windows/macOS always land here).
 */

import net from 'node:net';

import type { EnumeratedWindow } from './HudGameOverlay.js';

const SOCKET_COMMAND_TIMEOUT_MS = 1000;

/** The Hyprland command socket path for this session, or null off-Hyprland. */
export function hyprlandSocketPath(env: NodeJS.ProcessEnv, uid: number): string | null {
  const signature = env.HYPRLAND_INSTANCE_SIGNATURE;

  if (!signature) {
    return null;
  }

  const runtimeDir = env.XDG_RUNTIME_DIR ? `${env.XDG_RUNTIME_DIR}/hypr` : `/run/user/${uid}/hypr`;

  return `${runtimeDir}/${signature}/.socket.sock`;
}

/** Send one command and await the plain-text reply; null on timeout/error. */
export function hyprlandRequest(socketPath: string, command: string): Promise<string | null> {
  return new Promise((resolve) => {
    let payload = '';
    let completed = false;

    const socket = net.createConnection(socketPath);

    const complete = (result: string | null): void => {
      if (completed) {
        return;
      }
      completed = true;
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(SOCKET_COMMAND_TIMEOUT_MS, () => complete(null));
    socket.on('error', () => complete(null));
    socket.on('connect', () => socket.write(command));
    socket.on('data', (chunk) => {
      payload += chunk.toString('utf8');
    });
    socket.on('end', () => complete(payload));
  });
}

interface RawHyprlandClient {
  readonly address?: string;
  readonly at?: readonly [number, number];
  readonly class?: string;
  readonly pid?: number;
  readonly size?: readonly [number, number];
  readonly workspace?: { readonly id?: number };
  readonly focusHistoryID?: number;
}

/**
 * Parse a `j/clients` payload into front-to-back enumerated windows for
 * this session's workspace, excluding our own process. Malformed payloads
 * answer an empty list (a real answer: nothing visible to enumerate).
 */
export function parseHyprlandClients(payload: string, selfPid: number): EnumeratedWindow[] {
  let parsed: unknown;

  try {
    parsed = JSON.parse(payload);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) {
    return [];
  }

  const clients = parsed as RawHyprlandClient[];
  const self = clients.find((entry) => entry.pid === selfPid);
  const workspaceId = self?.workspace?.id;
  const scoped =
    workspaceId === undefined ? clients : clients.filter((entry) => entry.workspace?.id === workspaceId);

  return scoped
    .filter((entry) => entry.pid !== selfPid && (entry.size?.[0] ?? 0) > 0 && (entry.size?.[1] ?? 0) > 0)
    .sort((a, b) => (a.focusHistoryID ?? Number.MAX_SAFE_INTEGER) - (b.focusHistoryID ?? Number.MAX_SAFE_INTEGER))
    .map((entry) => ({
      appName: entry.class ?? '',
      pid: entry.pid,
      bounds: {
        x: entry.at?.[0] ?? 0,
        y: entry.at?.[1] ?? 0,
        width: entry.size?.[0] ?? 0,
        height: entry.size?.[1] ?? 0,
      },
    }));
}

/** Enumerate windows via the Hyprland socket, or null when unavailable/empty. */
export async function readHyprlandWindows(
  selfPid: number,
  env: NodeJS.ProcessEnv = process.env,
  uid: number = process.getuid?.() ?? 0,
): Promise<EnumeratedWindow[] | null> {
  const socketPath = hyprlandSocketPath(env, uid);

  if (!socketPath) {
    return null;
  }

  const reply = await hyprlandRequest(socketPath, 'j/clients');

  if (!reply) {
    return null;
  }

  const windows = parseHyprlandClients(reply, selfPid);
  return windows.length > 0 ? windows : null;
}
