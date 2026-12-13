/**
 * OpenSSH ControlMaster connection manager for SSH remote mode.
 *
 * Uses the system `ssh` client (not a JS SSH library) so it inherits
 * ~/.ssh/config, the agent, jump hosts (ProxyJump), and hardware keys for
 * free. No Electron import so it stays unit-testable without an app.
 *
 * Conventions:
 *  - ControlMaster=auto + ControlPersist so one handshake is reused across
 *    exec/forward operations (POSIX; Windows OpenSSH has no mux sockets and
 *    falls back to per-invocation auth plus persistent tunnel children).
 *  - BatchMode=yes for every programmatic invocation — a spawned ssh must
 *    never hang on an interactive prompt; auth failures fail fast.
 *  - StrictHostKeyChecking=accept-new (trust-on-first-use), never `no`.
 *    A host-key *change* fails closed with the verbatim OpenSSH error.
 *  - Every operation races a hard timeout; a half-open connection after
 *    sleep is treated as dead so the caller reconnects instead of retrying
 *    in place.
 */

import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_CONNECT_TIMEOUT_MS = 15_000;
export const DEFAULT_EXEC_TIMEOUT_MS = 20_000;
export const DEFAULT_FORWARD_TIMEOUT_MS = 15_000;
export const REMOTE_PROBE_TIMEOUT_SECS = 15;
export const CONTROL_PERSIST_SECONDS = 300;

const DEFAULT_TUNNEL_RESTART_LIMIT = 5;
const DEFAULT_TUNNEL_RESTART_DELAY_MS = 1_000;

// eslint-disable-next-line no-control-regex -- deliberately reject control chars in ssh targets
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;
const HOSTNAME_RE = /^[A-Za-z0-9._-]+$/;
const IPV6_RE = /^[0-9A-Fa-f:.]+(?:%[A-Za-z0-9._-]+)?$/;

export const SSH_ERROR = {
  UNREACHABLE: 'unreachable',
  AUTH_FAILED: 'auth-failed',
  HOST_KEY_CHANGED: 'host-key-changed',
  TIMEOUT: 'timeout',
  UNKNOWN: 'unknown',
} as const;

export type SshErrorKind = (typeof SSH_ERROR)[keyof typeof SSH_ERROR] | 'superseded';

export class SshConnectionError extends Error {
  readonly kind: SshErrorKind;

  constructor(kind: SshErrorKind, message: string) {
    super(message);
    this.name = 'SshConnectionError';
    this.kind = kind;
  }
}

export interface SshConnectionConfig {
  readonly host: string;
  readonly user?: string;
  readonly port?: number;
  readonly keyPath?: string;
}

type SpawnFn = (
  command: string,
  args: string[],
  options: { stdio: ['ignore' | 'pipe', 'ignore' | 'pipe', 'pipe'] },
) => ChildProcess;

export interface SshConnectionOptions {
  readonly mux?: boolean;
  readonly spawnFn?: SpawnFn;
  readonly rememberLog?: (message: string) => void;
  readonly connectTimeoutMs?: number;
  readonly execTimeoutMs?: number;
  readonly forwardTimeoutMs?: number;
  readonly tunnelRestartLimit?: number;
  readonly tunnelRestartDelayMs?: number;
  readonly controlDir?: string;
  readonly ownershipId?: string;
  readonly scope?: string;
  readonly effectiveConfigFingerprint?: string;
}

interface ControlIdentity {
  keyPath?: string;
  ownershipId?: string;
  scope?: string;
  effectiveConfigFingerprint?: string;
}

export function validateSshTarget(host: string, user: string, port: number): void {
  if (!host || typeof host !== 'string') {
    throw new Error('Unsafe SSH target: host is required.');
  }

  if (host.startsWith('-')) {
    throw new Error(`Unsafe SSH target: host must not start with a dash ("${host}").`);
  }

  if (CONTROL_CHAR_RE.test(host)) {
    throw new Error('Unsafe SSH target: host contains control characters.');
  }

  if (/\s/.test(host)) {
    throw new Error(
      'Invalid SSH host: contains whitespace. Enter only the destination (user@host or host) — no "ssh " prefix or extra options.',
    );
  }

  if (host.includes(',')) {
    throw new Error(
      `Invalid SSH host "${host}": commas are not valid in a hostname or IP (use dots, e.g. 192.168.1.10).`,
    );
  }

  if (host.includes(':')) {
    const colons = (host.match(/:/g) || []).length;

    if (colons < 2 || !IPV6_RE.test(host)) {
      throw new Error(
        `Invalid SSH host "${host.split(':')[0]}:<hidden>": unexpected ":" segment. ` +
          'Use host or host:port — and never put a password in the host field; Desktop SSH authenticates with keys.',
      );
    }
  } else if (!HOSTNAME_RE.test(host)) {
    throw new Error(`Invalid SSH host "${redactSecrets(host)}": not a valid hostname or IP address.`);
  }

  if (user && CONTROL_CHAR_RE.test(user)) {
    throw new Error('Unsafe SSH target: user contains control characters.');
  }

  if (user && user.startsWith('-')) {
    throw new Error(`Unsafe SSH target: user must not start with a dash ("${user}").`);
  }

  if (user && /[\s@]/.test(user)) {
    throw new Error(
      `Invalid SSH user "${user}": contains whitespace or "@". Enter only the destination (user@host) — no "ssh " prefix.`,
    );
  }

  const p = Number(port);

  if (!Number.isInteger(p) || p < 1 || p > 65535) {
    throw new Error(`Unsafe SSH port: ${port} (must be 1-65535).`);
  }
}

export function validateKeyPath(keyPath: string): void {
  if (!keyPath) {
    return;
  }

  if (CONTROL_CHAR_RE.test(keyPath)) {
    throw new Error('Unsafe SSH key path: contains control characters.');
  }

  if (keyPath.startsWith('-')) {
    throw new Error('Unsafe SSH key path: must not start with a dash ("' + keyPath + '").');
  }
}

const REDACTIONS: Array<[RegExp, string]> = [
  [/(ZAVORTH_DASHBOARD_SESSION_TOKEN=)(\S+)/g, '$1<redacted>'],
  [/(X-Zavorth-Session-Token["']?\s*[:=]\s*["']?)([^\s"'&]+)/gi, '$1<redacted>'],
  [/(Authorization["']?\s*:\s*Bearer\s+)(\S+)/gi, '$1<redacted>'],
  [/([?&](?:token|ticket)=)([^\s&"']+)/gi, '$1<redacted>'],
  [/(\S+@[^\s:]+):(?!\d+\b)[^\s:]+/g, '$1:<redacted>'],
];

export function redactSecrets(text: unknown): string {
  let out = String(text ?? '');

  for (const [pattern, replacement] of REDACTIONS) {
    out = out.replace(pattern, replacement);
  }

  return out;
}

function defaultControlDir(): string {
  if (process.platform === 'win32') {
    return path.join(os.tmpdir(), 'zavorth-desktop-ssh');
  }

  return path.join(os.homedir(), '.zavorth', 'desktop-ssh');
}

/**
 * Hashed, stable, short control-socket path: user@host:port plus identity
 * parts hashed to 16 hex chars so the full path stays under the 104-byte
 * sun_path limit, with a short per-user base dir.
 */
export function controlSocketPath(
  user: string,
  host: string,
  port: number,
  baseDir?: string,
  identity: ControlIdentity = {},
): string {
  const dir = baseDir || defaultControlDir();
  const keyPathIdentity = path.normalize(String(identity.keyPath || ''));

  const parts = [
    identity.ownershipId || '',
    identity.scope || '',
    user || '',
    host,
    Number(port),
    keyPathIdentity,
    identity.effectiveConfigFingerprint || '',
  ];

  const id = crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16);

  return path.join(dir, `${id}.sock`);
}

interface ArgConn {
  readonly controlPath: string;
  readonly host: string;
  readonly user: string;
  readonly port: number;
  readonly keyPath: string;
}

export function baseSshOptions(controlPath: string, connectTimeoutMs?: number): string[] {
  const connectSecs = Math.max(1, Math.round((connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS) / 1000));

  const mux = controlPath
    ? [
        '-o',
        `ControlPath=${controlPath}`,
        '-o',
        'ControlMaster=auto',
        '-o',
        `ControlPersist=${CONTROL_PERSIST_SECONDS}`,
      ]
    : [];

  return [
    ...mux,
    '-o',
    'BatchMode=yes',
    '-o',
    'StrictHostKeyChecking=accept-new',
    '-o',
    'ExitOnForwardFailure=yes',
    '-o',
    `ConnectTimeout=${connectSecs}`,
  ];
}

export function hostArgs(conn: ArgConn): string[] {
  const args: string[] = [];

  if (conn.port && Number(conn.port) !== 22) {
    args.push('-p', String(conn.port));
  }

  if (conn.keyPath) {
    validateKeyPath(conn.keyPath);
    args.push('-i', conn.keyPath);
  }

  return args;
}

export function sshTarget(user: string, host: string): string {
  return user ? `${user}@${host}` : host;
}

export function buildExecArgs(conn: ArgConn, remoteCommand: string, connectTimeoutMs?: number): string[] {
  return [
    ...baseSshOptions(conn.controlPath, connectTimeoutMs),
    ...hostArgs(conn),
    '--',
    sshTarget(conn.user, conn.host),
    remoteCommand,
  ];
}

export function buildControlArgs(conn: ArgConn, op: string, extra: string[] = [], connectTimeoutMs?: number): string[] {
  return [
    '-O',
    op,
    ...extra,
    ...baseSshOptions(conn.controlPath, connectTimeoutMs),
    ...hostArgs(conn),
    '--',
    sshTarget(conn.user, conn.host),
  ];
}

export function buildMasterArgs(conn: ArgConn, connectTimeoutMs?: number): string[] {
  return [
    '-M',
    '-N',
    '-f',
    ...baseSshOptions(conn.controlPath, connectTimeoutMs),
    ...hostArgs(conn),
    '--',
    sshTarget(conn.user, conn.host),
  ];
}

export function buildInteractiveSshArgs(
  conn: ArgConn,
  remoteCwd?: string,
  connectTimeoutMs?: number,
  remoteCommand?: string,
): string[] {
  const args = [
    '-tt',
    ...baseSshOptions(conn.controlPath, connectTimeoutMs),
    ...hostArgs(conn),
    '--',
    sshTarget(conn.user, conn.host),
  ];

  if (remoteCommand) {
    args.push(remoteCommand);
    return args;
  }

  const cwd = String(remoteCwd || '').trim();

  if (cwd) {
    const quoted = `'${cwd.replace(/'/g, `'\\''`)}'`;
    args.push(`cd ${quoted} 2>/dev/null; exec "$SHELL" -l`);
  } else {
    args.push('exec "$SHELL" -l');
  }

  return args;
}

/**
 * Wrap a remote command in a POSIX watchdog so a hung remote CLI is killed
 * remotely instead of orphaning when the local ssh child is SIGKILLed. The
 * sleeper's stdio is detached so an orphaned sleep cannot hold the pipes.
 */
export function withRemoteTimeout(remoteCommand: string, timeoutSecs = REMOTE_PROBE_TIMEOUT_SECS): string {
  const secs = Number.isFinite(timeoutSecs) && timeoutSecs > 0 ? Math.floor(timeoutSecs) : REMOTE_PROBE_TIMEOUT_SECS;

  return (
    `[ -n "\${ZSH_VERSION-}" ] || set -m 2>/dev/null; (${remoteCommand}) </dev/null & __htp=$!; set +m 2>/dev/null; ` +
    `(sleep ${secs} </dev/null >/dev/null 2>&1; kill -9 -- -$__htp 2>/dev/null; kill -9 $__htp 2>/dev/null) & __htw=$!; ` +
    `wait $__htp; __htrc=$?; ` +
    `kill $__htw 2>/dev/null; wait $__htw 2>/dev/null; ` +
    `exit $__htrc`
  );
}

export function forwardSpec(localPort: number, remotePort: number, remoteHost = '127.0.0.1'): string {
  return `127.0.0.1:${localPort}:${remoteHost}:${remotePort}`;
}

export function classifySshError(stderr: unknown): SshErrorKind {
  const text = String(stderr ?? '');

  // Order matters: the host-key-change banner also contains auth-ish text.
  if (
    /REMOTE HOST IDENTIFICATION HAS CHANGED|Host key verification failed|Offending (?:key|ECDSA|RSA|ED25519)/i.test(
      text,
    )
  ) {
    return SSH_ERROR.HOST_KEY_CHANGED;
  }

  if (
    /Permission denied|Too many authentication failures|no matching host key|publickey|password|keyboard-interactive/i.test(
      text,
    )
  ) {
    return SSH_ERROR.AUTH_FAILED;
  }

  if (
    /Could not resolve hostname|Connection refused|Connection timed out|No route to host|Network is unreachable|Operation timed out|port \d+: Connection/i.test(
      text,
    )
  ) {
    return SSH_ERROR.UNREACHABLE;
  }

  return SSH_ERROR.UNKNOWN;
}

export function sshErrorMessage(kind: SshErrorKind, conn: ArgConn, stderr?: unknown): string {
  const dest = sshTarget(conn.user, conn.host);

  switch (kind) {
    case SSH_ERROR.HOST_KEY_CHANGED:
      return (
        `The host key for ${dest} has CHANGED since you last connected. ` +
        `This could be a man-in-the-middle attack, or the server was reinstalled. ` +
        `SSH refused to connect. Verify the change is expected, then remove the old key ` +
        `with \`ssh-keygen -R ${conn.host}\` and reconnect.\n\n${String(stderr ?? '').trim()}`
      );

    case SSH_ERROR.AUTH_FAILED:
      return (
        `SSH authentication to ${dest} failed. Desktop runs ssh non-interactively ` +
        `(BatchMode), so a key requiring a passphrase or 2FA must be loaded into your ` +
        `ssh-agent first (e.g. \`ssh-add ~/.ssh/id_ed25519\`), or set an IdentityFile in ` +
        `~/.ssh/config. Original error: ${String(stderr ?? '').trim()}`
      );

    case SSH_ERROR.UNREACHABLE:
      return `Could not reach ${dest} over SSH. Check the host, port, and your network. Original error: ${String(stderr ?? '').trim()}`;

    case SSH_ERROR.TIMEOUT:
      return `SSH operation to ${dest} timed out. The connection may be half-open (e.g. after sleep); reconnecting.`;

    default:
      return `SSH error connecting to ${dest}: ${String(stderr ?? '').trim() || 'unknown failure'}`;
  }
}

interface RunSshResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

interface RunSshOptions {
  timeoutMs: number;
  spawnFn?: SpawnFn;
  stdinData?: string | Buffer;
  signal?: AbortSignal;
}

export function runSsh(args: string[], options: RunSshOptions): Promise<RunSshResult> {
  const { timeoutMs, spawnFn = spawn, stdinData, signal } = options;

  return new Promise<RunSshResult>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new SshConnectionError('superseded', 'SSH operation was cancelled.'));
      return;
    }

    let child: ChildProcess;

    try {
      child = spawnFn('ssh', args, { stdio: [stdinData != null ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }

    if (stdinData != null && child.stdin) {
      child.stdin.end(stdinData);
    }

    let stdout = '';
    let stderr = '';
    let settled = false;

    const onAbort = (): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      try {
        child.kill('SIGKILL');
      } catch {
        void 0;
      }
      reject(new SshConnectionError('superseded', 'SSH operation was cancelled.'));
    };

    const timer: ReturnType<typeof setTimeout> = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      try {
        child.kill('SIGKILL');
      } catch {
        void 0;
      }
      reject(new SshConnectionError(SSH_ERROR.TIMEOUT, `ssh timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    signal?.addEventListener('abort', onAbort, { once: true });

    if (signal?.aborted) {
      onAbort();
    }

    child.stdout?.on('data', (chunk: Buffer | string) => {
      stdout += String(chunk);
    });
    child.stderr?.on('data', (chunk: Buffer | string) => {
      stderr += String(chunk);
    });
    child.on('error', (error: Error) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      reject(error);
    });
    child.on('close', (code: number | null) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      resolve({ code, stdout, stderr });
    });
  });
}

export function stopTunnelChild(child: ChildProcess | null | undefined, timeoutMs = 5_000): Promise<void> {
  if (!child || child.exitCode != null || child.signalCode != null) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    let settled = false;

    const finish = (error?: unknown) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      child.off?.('exit', onExit);
      child.off?.('error', onError);
      if (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      } else {
        resolve();
      }
    };

    const onExit = (): void => finish();
    const onError = (error: Error): void => finish(error);
    const timer: ReturnType<typeof setTimeout> = setTimeout(
      () => finish(new Error('SSH tunnel did not exit after termination.')),
      timeoutMs,
    );
    child.once('exit', onExit);
    child.once('error', onError);

    try {
      if (!child.kill()) {
        finish(new Error('SSH tunnel termination was refused.'));
      }
    } catch (error) {
      finish(error);
    }
  });
}

interface TunnelState {
  alive: boolean;
  child: ChildProcess | null;
  restarts: number;
  restartTimer: ReturnType<typeof setTimeout> | null;
  stopping: boolean;
}

/** OpenSSH connection manager: ControlMaster on POSIX, per-op + tunnel children on Windows. */
export class SshConnection {
  readonly host: string;
  readonly user: string;
  readonly port: number;
  readonly keyPath: string;
  readonly controlPath: string;

  private readonly spawnFn: SpawnFn;
  private readonly rememberLog: (message: string) => void;
  private readonly connectTimeoutMs: number;
  private readonly execTimeoutMs: number;
  private readonly forwardTimeoutMs: number;
  private readonly tunnelRestartLimit: number;
  private readonly tunnelRestartDelayMs: number;
  private readonly mux: boolean;
  private readonly tunnels = new Map<string, TunnelState>();
  private opened = false;

  constructor(config: SshConnectionConfig, opts: SshConnectionOptions = {}) {
    if (!config?.host) {
      throw new Error('SshConnection requires a host.');
    }

    const port = config.port ? Number(config.port) : 22;
    validateSshTarget(config.host, config.user ?? '', port);

    if (config.keyPath) {
      validateKeyPath(config.keyPath);
    }

    this.host = config.host;
    this.user = config.user ?? '';
    this.port = port;
    this.keyPath = config.keyPath ?? '';
    // Windows OpenSSH has no ControlMaster (mux sockets were never
    // implemented on Win32) — fall back to one ssh invocation per operation
    // and a persistent `ssh -N -L` child per tunnel.
    this.mux = opts.mux ?? process.platform !== 'win32';
    this.controlPath = this.mux
      ? controlSocketPath(this.user, this.host, this.port, opts.controlDir, {
          keyPath: this.keyPath,
          ownershipId: opts.ownershipId,
          scope: opts.scope,
          effectiveConfigFingerprint: opts.effectiveConfigFingerprint,
        })
      : '';
    this.spawnFn = opts.spawnFn ?? spawn;
    this.rememberLog = typeof opts.rememberLog === 'function' ? opts.rememberLog : () => undefined;
    this.connectTimeoutMs = opts.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
    this.execTimeoutMs = opts.execTimeoutMs ?? DEFAULT_EXEC_TIMEOUT_MS;
    this.forwardTimeoutMs = opts.forwardTimeoutMs ?? DEFAULT_FORWARD_TIMEOUT_MS;
    this.tunnelRestartLimit = opts.tunnelRestartLimit ?? DEFAULT_TUNNEL_RESTART_LIMIT;
    this.tunnelRestartDelayMs = opts.tunnelRestartDelayMs ?? DEFAULT_TUNNEL_RESTART_DELAY_MS;
  }

  private argConn(): ArgConn {
    return {
      controlPath: this.controlPath,
      host: this.host,
      user: this.user,
      port: this.port,
      keyPath: this.keyPath,
    };
  }

  private logLine(message: string): void {
    this.rememberLog(redactSecrets(`[ssh] ${message}`));
  }

  private fail(errorOrStderr: unknown, fallbackKind: SshErrorKind = SSH_ERROR.UNKNOWN): SshConnectionError {
    if (errorOrStderr instanceof SshConnectionError && errorOrStderr.kind === 'superseded') {
      return errorOrStderr;
    }

    if (errorOrStderr instanceof SshConnectionError && errorOrStderr.kind === SSH_ERROR.TIMEOUT) {
      return new SshConnectionError(SSH_ERROR.TIMEOUT, sshErrorMessage(SSH_ERROR.TIMEOUT, this.argConn()));
    }

    const stderr =
      typeof errorOrStderr === 'string'
        ? errorOrStderr
        : errorOrStderr instanceof Error
          ? errorOrStderr.message
          : String(errorOrStderr ?? '');
    const kind = stderr ? classifySshError(stderr) : fallbackKind;
    return new SshConnectionError(kind, sshErrorMessage(kind, this.argConn(), stderr));
  }

  async open(options: { signal?: AbortSignal } = {}): Promise<void> {
    const { signal } = options;

    if (await this.isAlive({ signal })) {
      // -O check passing is not proof the master works: verify with a real
      // exec before trusting it; on failure, evict and dial fresh.
      if (!this.mux || (await this.verifyMuxChannel({ signal }))) {
        this.opened = true;
        return;
      }

      this.logLine('existing control master failed exec verification; evicting stale master');
      await this.evictStaleMaster();
    }

    if (!this.mux) {
      this.logLine(`connecting (no-mux) to ${sshTarget(this.user, this.host)}:${this.port}`);
      let result: RunSshResult;

      try {
        result = await runSsh(buildExecArgs(this.argConn(), 'exit 0', this.connectTimeoutMs), {
          timeoutMs: this.connectTimeoutMs,
          spawnFn: this.spawnFn,
          ...(signal ? { signal } : {}),
        });
      } catch (error) {
        throw this.fail(error, SSH_ERROR.UNREACHABLE);
      }

      if (result.code !== 0) {
        throw this.fail(result.stderr, SSH_ERROR.UNREACHABLE);
      }

      this.opened = true;
      this.logLine('connection verified (no-mux; per-operation ssh)');
      return;
    }

    const controlDir = path.dirname(this.controlPath);

    try {
      fs.mkdirSync(controlDir, { recursive: true, mode: 0o700 });
    } catch {
      void 0;
    }

    if (process.platform !== 'win32') {
      const stats = fs.lstatSync(controlDir);

      if (stats.isSymbolicLink()) {
        throw new Error(`Unsafe SSH control dir: ${controlDir} is a symlink.`);
      }

      if (!stats.isDirectory()) {
        throw new Error(`Unsafe SSH control dir: ${controlDir} is not a directory.`);
      }

      const uid = process.getuid?.();
      if (uid !== undefined && stats.uid !== uid) {
        throw new Error(`Unsafe SSH control dir: ${controlDir} is owned by uid ${stats.uid}, not ${uid}.`);
      }

      if ((stats.mode & 0o777) !== 0o700) {
        fs.chmodSync(controlDir, 0o700);
      }
    }

    this.logLine(`opening control master to ${sshTarget(this.user, this.host)}:${this.port}`);
    let result: RunSshResult;

    try {
      result = await runSsh(buildMasterArgs(this.argConn(), this.connectTimeoutMs), {
        timeoutMs: this.connectTimeoutMs,
        spawnFn: this.spawnFn,
        ...(signal ? { signal } : {}),
      });
    } catch (error) {
      throw this.fail(error, SSH_ERROR.UNREACHABLE);
    }

    if (result.code !== 0) {
      throw this.fail(result.stderr, SSH_ERROR.UNREACHABLE);
    }

    this.opened = true;
    this.logLine('control master established');
  }

  async isAlive(options: { signal?: AbortSignal } = {}): Promise<boolean> {
    if ([...this.tunnels.values()].some((tunnel) => tunnel.alive === false)) {
      return false;
    }

    const args = this.mux
      ? buildControlArgs(this.argConn(), 'check', [], this.connectTimeoutMs)
      : buildExecArgs(this.argConn(), 'exit 0', this.connectTimeoutMs);

    try {
      const result = await runSsh(args, {
        timeoutMs: this.connectTimeoutMs,
        spawnFn: this.spawnFn,
        ...(options.signal ? { signal: options.signal } : {}),
      });
      return result.code === 0;
    } catch (error) {
      if (error instanceof SshConnectionError && error.kind === 'superseded') {
        throw error;
      }
      return false;
    }
  }

  private async verifyMuxChannel(options: { signal?: AbortSignal } = {}): Promise<boolean> {
    try {
      const result = await runSsh(buildExecArgs(this.argConn(), 'exit 0', this.connectTimeoutMs), {
        timeoutMs: this.connectTimeoutMs,
        spawnFn: this.spawnFn,
        ...(options.signal ? { signal: options.signal } : {}),
      });
      return result.code === 0;
    } catch (error) {
      if (error instanceof SshConnectionError && error.kind === 'superseded') {
        throw error;
      }
      return false;
    }
  }

  private async evictStaleMaster(): Promise<void> {
    try {
      await runSsh(buildControlArgs(this.argConn(), 'exit', [], this.connectTimeoutMs), {
        timeoutMs: this.connectTimeoutMs,
        spawnFn: this.spawnFn,
      });
    } catch {
      void 0;
    }

    try {
      fs.unlinkSync(this.controlPath);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        this.logLine(`could not remove stale control socket (${code}); a fresh master may not dial`);
      }
    }
  }

  async exec(remoteCommand: string, options: { timeoutMs?: number; stdinData?: string | Buffer } = {}): Promise<string> {
    let result: RunSshResult;

    try {
      result = await runSsh(buildExecArgs(this.argConn(), remoteCommand, this.connectTimeoutMs), {
        timeoutMs: options.timeoutMs ?? this.execTimeoutMs,
        spawnFn: this.spawnFn,
        ...(options.stdinData != null ? { stdinData: options.stdinData } : {}),
      });
    } catch (error) {
      throw this.fail(error);
    }

    if (result.code !== 0) {
      throw this.fail(result.stderr);
    }

    return result.stdout;
  }

  private startNoMuxTunnelChild(tunnel: TunnelState, spec: string, args: string[], localPort: number): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const child = this.spawnFn('ssh', args, { stdio: ['ignore', 'ignore', 'pipe'] });
      tunnel.child = child;
      let stderr = '';
      let readyConfirmed = false;
      let settled = false;
      let downHandled = false;

      const readyTimeout: ReturnType<typeof setTimeout> = setTimeout(() => {
        finishFail(new Error('tunnel did not confirm local forwarding'));
      }, this.forwardTimeoutMs);
      readyTimeout.unref?.();

      const finishOk = (): void => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(readyTimeout);
        resolve();
      };

      const finishFail = (error: Error & { tunnelStderr?: string }): void => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(readyTimeout);
        error.tunnelStderr = stderr;
        reject(error);
      };

      const onDown = (cause: string, error: Error): void => {
        if (!readyConfirmed) {
          tunnel.alive = tunnel.child === child ? false : tunnel.alive;
          finishFail(error);
          return;
        }

        if (downHandled || tunnel.child !== child) {
          return;
        }

        downHandled = true;
        this.handleNoMuxTunnelFlap(tunnel, spec, args, localPort, cause);
      };

      const readyPattern = new RegExp(`Local forwarding listening on .* port ${localPort}\\b`);
      child.stderr?.on('data', (chunk: Buffer | string) => {
        if (readyConfirmed) {
          return;
        }
        stderr = `${stderr}${String(chunk)}`.slice(-16_384);
        if (readyPattern.test(stderr)) {
          readyConfirmed = true;
          finishOk();
        }
      });
      child.on('error', (error: Error) => onDown(`tunnel process failed (${error.message})`, error));
      child.on('exit', (code: number | null) =>
        onDown(`tunnel process exited with code ${code}`, new Error(`tunnel process exited with code ${code}`)),
      );
      child.on('close', (code: number | null) =>
        onDown(`tunnel process closed with code ${code}`, new Error(`tunnel process closed with code ${code}`)),
      );
    });
  }

  private handleNoMuxTunnelFlap(tunnel: TunnelState, spec: string, args: string[], localPort: number, cause: string): void {
    if (tunnel.stopping || this.tunnels.get(spec) !== tunnel) {
      tunnel.alive = false;
      return;
    }

    if (tunnel.restarts >= this.tunnelRestartLimit) {
      tunnel.alive = false;
      this.logLine(
        `tunnel 127.0.0.1:${localPort} down (${cause}); restart budget exhausted (${this.tunnelRestartLimit})`,
      );
      return;
    }

    tunnel.restarts += 1;
    this.logLine(
      `tunnel 127.0.0.1:${localPort} flapped (${cause}); restarting (${tunnel.restarts}/${this.tunnelRestartLimit}) in ${this.tunnelRestartDelayMs}ms`,
    );

    const timer: ReturnType<typeof setTimeout> = setTimeout(() => {
      tunnel.restartTimer = null;

      if (tunnel.stopping || this.tunnels.get(spec) !== tunnel) {
        tunnel.alive = false;
        return;
      }

      this.startNoMuxTunnelChild(tunnel, spec, args, localPort).then(
        () => {
          tunnel.alive = true;
          this.logLine(`tunnel 127.0.0.1:${localPort} restarted`);
        },
        (error: unknown) => {
          void Promise.resolve(stopTunnelChild(tunnel.child)).catch(() => undefined);
          this.handleNoMuxTunnelFlap(
            tunnel,
            spec,
            args,
            localPort,
            `restart failed: ${error instanceof Error ? error.message : String(error)}`,
          );
        },
      );
    }, this.tunnelRestartDelayMs);

    timer.unref?.();
    tunnel.restartTimer = timer;
  }

  async forward(localPort: number, remotePort: number, remoteHost = '127.0.0.1'): Promise<void> {
    const spec = forwardSpec(localPort, remotePort, remoteHost);
    this.logLine(`forwarding 127.0.0.1:${localPort} -> ${remoteHost}:${remotePort}`);

    if (!this.mux) {
      const args = [
        ...baseSshOptions('', this.connectTimeoutMs),
        ...hostArgs(this.argConn()),
        '-v',
        '-N',
        '-L',
        spec,
        '--',
        sshTarget(this.user, this.host),
      ];

      const tunnel: TunnelState = { alive: true, child: null, restarts: 0, restartTimer: null, stopping: false };
      this.tunnels.set(spec, tunnel);

      try {
        await this.startNoMuxTunnelChild(tunnel, spec, args, localPort);
      } catch (error) {
        try {
          await stopTunnelChild(tunnel.child);
          this.tunnels.delete(spec);
        } catch (stopError) {
          throw this.fail(stopError, SSH_ERROR.UNKNOWN);
        }

        const tunnelStderr = (error as { tunnelStderr?: string }).tunnelStderr;
        throw this.fail(tunnelStderr || error, SSH_ERROR.UNKNOWN);
      }

      return;
    }

    const args = buildControlArgs(this.argConn(), 'forward', ['-L', spec], this.connectTimeoutMs);
    let result: RunSshResult;

    try {
      result = await runSsh(args, { timeoutMs: this.forwardTimeoutMs, spawnFn: this.spawnFn });
    } catch (error) {
      throw this.fail(error);
    }

    if (result.code !== 0) {
      throw this.fail(result.stderr);
    }
  }

  async cancelForward(localPort: number, remotePort: number, remoteHost = '127.0.0.1'): Promise<void> {
    const spec = forwardSpec(localPort, remotePort, remoteHost);

    if (!this.mux) {
      const tunnel = this.tunnels.get(spec);

      if (tunnel) {
        tunnel.stopping = true;
        tunnel.alive = false;

        if (tunnel.restartTimer) {
          clearTimeout(tunnel.restartTimer);
          tunnel.restartTimer = null;
        }

        await stopTunnelChild(tunnel.child);
        this.tunnels.delete(spec);
        this.logLine(`cancelled forward 127.0.0.1:${localPort}`);
      }

      return;
    }

    const args = buildControlArgs(this.argConn(), 'cancel', ['-L', spec], this.connectTimeoutMs);

    try {
      await runSsh(args, { timeoutMs: this.forwardTimeoutMs, spawnFn: this.spawnFn });
      this.logLine(`cancelled forward 127.0.0.1:${localPort}`);
    } catch (error) {
      this.logLine(`cancelForward failed (ignored): ${redactSecrets(error instanceof Error ? error.message : String(error))}`);
    }
  }

  async close(): Promise<void> {
    if (!this.opened) {
      return;
    }

    if (!this.mux) {
      for (const [spec, tunnel] of this.tunnels) {
        tunnel.stopping = true;
        tunnel.alive = false;

        if (tunnel.restartTimer) {
          clearTimeout(tunnel.restartTimer);
          tunnel.restartTimer = null;
        }

        await stopTunnelChild(tunnel.child);
        this.tunnels.delete(spec);
      }

      this.opened = false;
      this.logLine('connection closed (no-mux tunnels killed)');
      return;
    }

    const args = buildControlArgs(this.argConn(), 'exit', [], this.connectTimeoutMs);

    try {
      const result = await runSsh(args, { timeoutMs: this.connectTimeoutMs, spawnFn: this.spawnFn });

      if (result.code !== 0) {
        throw this.fail(result.stderr);
      }

      this.logLine('control master closed');
    } catch (error) {
      this.logLine(
        `close failed; removing control socket: ${redactSecrets(error instanceof Error ? error.message : String(error))}`,
      );

      try {
        fs.unlinkSync(this.controlPath);
      } catch {
        void 0;
      }
    }

    this.opened = false;
  }
}

/** Free local port for a tunnel's local end (bind 127.0.0.1:0, read, release). */
export function pickLocalPort(): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as net.AddressInfo;
      server.close(() => resolve(address.port));
    });
  });
}

export function createSshProbeConnection(config: SshConnectionConfig, options: SshConnectionOptions = {}): SshConnection {
  return new SshConnection(config, { ...options, mux: false });
}

/** Bootstrap loops poll a remote for readiness; a newer attempt aborts the signal so the stale one unwinds. */
export function assertBootstrapNotSuperseded(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new SshConnectionError('superseded', 'SSH bootstrap was cancelled.');
  }
}
