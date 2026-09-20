/**
 * backend-probes.ts
 *
 * Cheap "does this candidate backend actually work" checks used by
 * resolveZavorthBackend (main.ts).
 */

import { spawn } from 'node:child_process'

/** Default probe budget. 5s false-negativeed healthy Windows cold starts (#61764). */
const DEFAULT_PROBE_TIMEOUT_MS = 15_000

/**
 * Resolve the backend probe timeout (ms).
 * Honours ZAVORTH_PROBE_TIMEOUT_MS / HERMES_PROBE_TIMEOUT_MS when it parses as a positive integer.
 */
function resolveProbeTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.ZAVORTH_PROBE_TIMEOUT_MS || env.HERMES_PROBE_TIMEOUT_MS

  if (raw == null || raw === '') {
    return DEFAULT_PROBE_TIMEOUT_MS
  }

  const n = Number.parseInt(String(raw), 10)

  if (!Number.isFinite(n) || n <= 0) {
    return DEFAULT_PROBE_TIMEOUT_MS
  }

  // Clamp absurd values (ms) so a typo can't hang startup forever.
  return Math.min(n, 120_000)
}

const PROBE_TIMEOUT_MS = resolveProbeTimeoutMs()

function isTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false
  }

  const e = err as { code?: string; killed?: boolean; signal?: string }

  if (e.killed === true) {
    return true
  }

  if (e.code === 'ETIMEDOUT') {
    return true
  }

  // Node marks timed-out execFileSync with SIGTERM on some platforms.
  if (e.signal === 'SIGTERM') {
    return true
  }

  return false
}

/**
 * Run without blocking the event loop; on timeout only, retry once before failing.
 * Non-timeout failures (ENOENT, non-zero exit) fail immediately.
 */
async function execProbe(
  command: string,
  args: string[],
  options: {
    cwd?: string
    env?: NodeJS.ProcessEnv
    stdio: 'ignore'
    timeout: number
    shell?: boolean
    windowsHide?: boolean
  }
): Promise<void> {
  const run = () =>
    new Promise<void>((resolve, reject) => {
      const child = spawn(command, args, options)
      child.once('error', reject)
      child.once('close', (code, signal) => {
        // A timed-out probe may handle SIGTERM and exit zero; it is still a timeout.
        if (code === 0 && !child.killed) {
          resolve()
        } else {
          reject(
            Object.assign(new Error(`Runtime probe failed: ${command} (${signal || code})`), {
              code,
              signal,
              killed: child.killed
            })
          )
        }
      })
    })

  try {
    await run()
  } catch (err) {
    if (!isTimeoutError(err)) {
      throw err
    }

    // One cold-cache / AV miss should not force installer update.
    await run()
  }
}

/**
 * Return the Python snippet used to verify the managed backend runtime can
 * import far enough to launch the CLI.
 */
function zavorthRuntimeImportProbe(): string {
  return 'import yaml; import dotenv; try:\n import zavorth.config\nexcept ImportError:\n import hermes_cli.config'
}

export const zavorthRuntimeImportProbe = zavorthRuntimeImportProbe

/**
 * Return true iff the backend runtime import probe exits 0.
 */
async function canImportZavorthCli(pythonPath: string, opts: { env?: Record<string, string> } = {}): Promise<boolean> {
  if (!pythonPath) {
    return false
  }

  try {
    await execProbe(pythonPath, ['-c', zavorthRuntimeImportProbe()], {
      env: { ...process.env, ...(opts.env || {}) },
      stdio: 'ignore',
      timeout: PROBE_TIMEOUT_MS,
      windowsHide: true
    })

    return true
  } catch {
    return false
  }
}

export const canImportHermesCli = canImportZavorthCli

/**
 * An explicit desktop backend command is a deployment contract, not a PATH
 * discovery candidate.
 */
function shouldTrustZavorthOverride(override?: string): boolean {
  return typeof override === 'string' && override.trim().length > 0
}

export const shouldTrustHermesOverride = shouldTrustZavorthOverride

async function verifyZavorthCli(commandPath: string, opts?: { shell?: boolean }): Promise<boolean> {
  if (!commandPath) {
    return false
  }

  try {
    await execProbe(commandPath, ['--version'], {
      stdio: 'ignore',
      timeout: PROBE_TIMEOUT_MS,
      shell: Boolean(opts?.shell),
      windowsHide: true
    })

    return true
  } catch {
    return false
  }
}

export const verifyHermesCli = verifyZavorthCli

export {
  canImportZavorthCli,
  DEFAULT_PROBE_TIMEOUT_MS,
  execProbe,
  isTimeoutError,
  PROBE_TIMEOUT_MS,
  resolveProbeTimeoutMs,
  shouldTrustZavorthOverride,
  verifyZavorthCli,
  zavorthRuntimeImportProbe
}
