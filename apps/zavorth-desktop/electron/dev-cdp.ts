/**
 * Dev Chrome DevTools Protocol exposure for the desktop renderer.
 *
 * The renderer is a Chromium page, so `--remote-debugging-port` turns it into
 * something the repo's existing CDP tooling can attach to and read the live
 * DOM from. Every one of those scripts already defaults to 9222.
 *
 *  - packaged build               → always closed, whatever the env says.
 *  - no dev server in this run    → closed (an unpackaged run against dist/
 *    is how the packaged app gets smoke tested; it should behave like the
 *    packaged app).
 *  - otherwise                    → open on 9222, or ZAVORTH_DESKTOP_CDP_PORT.
 *
 * `ZAVORTH_DESKTOP_CDP_PORT=off` (or `0` / `false` / `no`) opts out. The port
 * binds to loopback (Chromium's default) and the address is deliberately not
 * configurable: there is no reason to expose a renderer debugger off-host.
 */

/** Why the port is closed, for a one-line log the developer can act on. */
type ClosedReason = 'packaged' | 'no-dev-server' | 'opted-out' | 'invalid-port';

export type DevCdpDecision = { port: number; reason: null } | { port: null; reason: ClosedReason };

export interface DevCdpInput {
  env: Record<string, string | undefined>;
  isPackaged: boolean;
  devServer: string | undefined;
}

/** What every script under scripts/ already reaches for. */
const DEFAULT_PORT = 9222;

// Below 1024 needs privileges on most platforms; 65535 is the ceiling.
const MIN_PORT = 1024;
const MAX_PORT = 65535;

const OPT_OUT = new Set(['0', 'off', 'false', 'no']);

/**
 * Decide whether this run may expose a renderer debugging port, and on which
 * port. Pure: every input is passed in, so the gate is testable without an
 * Electron app or a real environment.
 */
export function resolveDevCdpPort({ env, isPackaged, devServer }: DevCdpInput): DevCdpDecision {
  // Packaged wins over everything. Checked first so no combination of
  // environment variables can talk a shipped build into opening the port.
  if (isPackaged) {
    return { port: null, reason: 'packaged' };
  }

  if (!devServer) {
    return { port: null, reason: 'no-dev-server' };
  }

  const requested = (env.ZAVORTH_DESKTOP_CDP_PORT ?? '').trim();

  if (!requested) {
    return { port: DEFAULT_PORT, reason: null };
  }

  if (OPT_OUT.has(requested.toLowerCase())) {
    return { port: null, reason: 'opted-out' };
  }

  const port = Number(requested);

  if (!Number.isInteger(port) || port < MIN_PORT || port > MAX_PORT) {
    return { port: null, reason: 'invalid-port' };
  }

  return { port, reason: null };
}

/** One-line explanation for a closed port, or null when it opened. */
export function describeDevCdpDecision(decision: DevCdpDecision): string | null {
  switch (decision.reason) {
    case null:
      return null;

    case 'invalid-port':
      return `ZAVORTH_DESKTOP_CDP_PORT is not a valid port (expected an integer ${MIN_PORT}-${MAX_PORT}, or "off"); renderer debugging is disabled.`;

    case 'opted-out':
      return 'renderer debugging disabled by ZAVORTH_DESKTOP_CDP_PORT.';

    // Packaged and dist-run builds are closed by design — the common case, not
    // worth a line of startup noise.
    case 'packaged':

    case 'no-dev-server':
      return null;
  }
}
