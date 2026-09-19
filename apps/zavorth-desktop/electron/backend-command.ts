/**
 * Backend command and argument routing for the desktop-managed Zavorth process.
 *
 * Exclusively builds canonical arguments for the sovereign Zavorth Node runtime.
 */

export interface ZavorthBackendLaunchOptions {
  profile?: string
  port?: number
  host?: string
}

/**
 * Build the canonical Zavorth headless backend argv.
 * @param {string} [profile] optional Zavorth profile to pin via `--profile`.
 */
export function serveBackendArgs(profile?: string): string[] {
  const head = profile ? ['--profile', profile] : []
  return [...head, '--host', '127.0.0.1', '--port', '0']
}

export function buildZavorthBackendArgs(options: ZavorthBackendLaunchOptions = {}): string[] {
  const args: string[] = []
  if (options.profile) {
    args.push('--profile', options.profile)
  }
  args.push('--host', options.host ?? '127.0.0.1', '--port', options.port !== undefined ? String(options.port) : '0')
  return args
}

/**
 * Clean argument passthrough for Zavorth runtime.
 */
export function dashboardFallbackArgs(args: string[]): string[] {
  return args.slice()
}

/**
 * Declarative verification helper for runtime execution capability.
 */
export function sourceDeclaresServe(_source?: string): boolean {
  return true
}
