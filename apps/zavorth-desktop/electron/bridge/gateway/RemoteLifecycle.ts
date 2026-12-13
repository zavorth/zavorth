/**
 * Remote Zavorth dashboard lifecycle over SSH for SSH remote mode.
 *
 * Composes an injected SshConnection (exec) with HTTP probes through the
 * established tunnel (injected) and served-token adoption (injected):
 *  - locate the Zavorth install on the remote (login-shell probe),
 *  - gate the remote platform to Linux/macOS via `uname`,
 *  - reuse an owned dashboard via lockfile + AUTHENTICATED ownership probe
 *    (pid liveness alone is insufficient),
 *  - spawn a fresh detached `--isolated --port 0` dashboard under the
 *    remote update mutex and scrape its readiness port,
 *  - adopt the token the dashboard actually serves,
 *  - clean up a stale dashboard only when it is provably ours.
 *
 * No Electron import so it stays unit-testable with fakes. The minted
 * dashboard session token is the SPAWN credential; after readiness the
 * caller adopts the SERVED token and its fingerprint is what lands in the
 * lockfile, so reuse checks the credential that actually authenticates.
 */

import crypto from 'node:crypto';

import { assertBootstrapNotSuperseded, withRemoteTimeout } from './SshConnection.js';

export const LOCKFILE_SCHEMA_VERSION = 2;
// Bumped when the desktop<->dashboard reuse contract changes in a way that
// makes an old running dashboard unsafe to reattach to.
export const PROTOCOL_VERSION = 1;
export const REMOTE_LOCK_DIR = '~/.zavorth/desktop-ssh';
export const SUPPORTED_REMOTE_OS = new Set(['Linux', 'Darwin']);
export const DEFAULT_READY_TIMEOUT_MS = 45_000;
// The remote log is `>> log 2>&1`: merged, not line-accurate.
export const READY_RE =
  /(?:(?<!\w)ZAVORTH_(?:BACKEND|DASHBOARD)_READY port=(\d+)|(?<!\w)ZavorthControl web online at http:\/\/(?:[0-9.]+|\[::1\]|localhost):(\d+)|(?<!\w)Gateway Host listening on http:\/\/(?:[0-9.]+|\[::1\]|localhost):(\d+))/;

const READY_POLL_INTERVAL_MS = 750;
const REMOTE_NOFILE_SOFT_LIMIT = 65_536;
const PROFILE_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;

export class RemoteLifecycleError extends Error {
  readonly kind: string;
  cleanupCause?: unknown;

  constructor(kind: string, message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = 'RemoteLifecycleError';
    this.kind = kind;
    if (options && 'cause' in options) {
      (this as { cause?: unknown }).cause = options.cause;
    }
  }
}

export interface RemoteSshExecLike {
  exec(command: string, options?: { timeoutMs?: number; stdinData?: string | Buffer }): Promise<string>;
}

export interface RemoteLockRecord {
  schemaVersion?: number;
  pid: number;
  port: number;
  ownershipId: string;
  spawnNonce: string;
  tokenFingerprint: string;
  protocolVersion?: number;
  profile: string;
  zavorthPath: string;
  zavorthHome: string;
  logPath: string;
  startedAt: string;
  creationTime?: string;
}

export interface LockfileSkew {
  skew: true;
  reason: string;
}

export type LockfileRead = RemoteLockRecord | LockfileSkew | null;

export interface RemoteDashboardConnection {
  baseUrl: string;
  token: string;
  tokenFingerprint: string;
  remotePort: number;
  localPort: number;
  pid: number;
  reused: boolean;
  platform: { os: string; arch: string };
  zavorthPath: string;
  zavorthVersion: string;
  ownershipId: string;
  spawnNonce: string;
  logPath: string;
  zavorthHome: string;
  startedAt: string;
  creationTime: string;
}

export interface RemoteLifecycleDeps {
  ssh: RemoteSshExecLike;
  profile?: string;
  remoteZavorthPath?: string;
  ownershipId: string;
  forward: (localPort: number, remotePort: number) => Promise<void>;
  cancelForward?: (localPort: number, remotePort: number) => Promise<void>;
  pickLocalPort: () => Promise<number>;
  waitForZavorth: (baseUrl: string, token: string) => Promise<void>;
  probeReuseProof: (baseUrl: string, token: string, spawnNonce: string) => Promise<unknown>;
  adoptServedToken: (
    baseUrl: string,
    expectedToken: string,
    options: { childAlive: () => boolean; label: string; rememberLog?: (message: string) => void },
  ) => Promise<string>;
  rememberLog?: (message: string) => void;
  readyTimeoutMs?: number;
  guestOnboarding?: boolean;
  signal?: AbortSignal;
  reuseToken?: string;
  platform?: { os: string; arch: string };
}

export function classifySshReuseProof(
  proof: unknown,
  spawnNonce: string,
): 'authenticated-ok' | 'authenticated-stale' {
  const record = proof && typeof proof === 'object' ? (proof as Record<string, unknown>) : null;
  return record?.ok === true &&
    record.sshOwnerNonce === spawnNonce &&
    record.protocolVersion === PROTOCOL_VERSION &&
    record.runtimeIntact !== false
    ? 'authenticated-ok'
    : 'authenticated-stale';
}

export function mintToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

// Fingerprint a token for the lockfile — never store the raw secret remotely.
export function fingerprintToken(token: string): string {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex').slice(0, 32);
}

export function validateOwnershipId(ownershipId: string): string {
  const value = String(ownershipId || '');

  if (!/^[0-9a-f]{32}$/.test(value)) {
    throw new Error('SSH ownership ID is invalid.');
  }

  return value;
}

export function validateSpawnNonce(spawnNonce: string): string {
  const value = String(spawnNonce || '');

  if (!/^[0-9a-f]{16}$/.test(value)) {
    throw new Error('SSH spawn nonce is invalid.');
  }

  return value;
}

export function ownershipDirectory(ownershipId: string): string {
  return `${REMOTE_LOCK_DIR}/${validateOwnershipId(ownershipId)}`;
}

export function lockfilePath(ownershipId: string): string {
  return `${ownershipDirectory(ownershipId)}/backend.lock.json`;
}

function lockfileSkew(reason: string): LockfileSkew {
  return { skew: true, reason: String(reason) };
}

export function isLockfileSkew(lock: LockfileRead | undefined): lock is LockfileSkew {
  return Boolean(lock) && (lock as LockfileSkew).skew === true;
}

export function connectReservationPath(ownershipId: string): string {
  return `${ownershipDirectory(ownershipId)}/.connect.lock`;
}

export function spawnLogPath(ownershipId: string, spawnNonce: string): string {
  return `${ownershipDirectory(ownershipId)}/${validateSpawnNonce(spawnNonce)}.log`;
}

export function spawnTokenPath(ownershipId: string, spawnNonce: string): string {
  return `${ownershipDirectory(ownershipId)}/${validateSpawnNonce(spawnNonce)}.token`;
}

// shell-single-quote a value for safe interpolation into a remote command.
export function shq(value: unknown): string {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

export function validateRemotePath(p: string): void {
  const s = String(p || '');

  if (!s) {
    throw new Error('Remote path must not be empty.');
  }

  // eslint-disable-next-line no-control-regex -- deliberately reject NUL in remote paths
  if (/[\x00\n\r]/.test(s)) {
    throw new Error('Unsafe remote path: contains NUL or newline.');
  }

  if (s === '~' || s.startsWith('~/') || s.startsWith('/')) {
    return;
  }

  throw new Error(`Remote path must be absolute or start with ~/: "${s}"`);
}

export function expandRemotePath(p: string): string {
  validateRemotePath(p);

  if (p === '~') {
    return '"$HOME"';
  }

  if (p.startsWith('~/')) {
    return '"$HOME"' + shq(p.slice(1));
  }

  return shq(p);
}

/**
 * Resolve the remote zavorth executable. An EXPLICIT path is honored
 * strictly (path-naming error if not executable — never silently falls back
 * to a different install). A BLANK path auto-detects via login-shell
 * `command -v`, then known install paths.
 */
export async function locateZavorth(ssh: RemoteSshExecLike, remoteZavorthPath: string): Promise<string> {
  const isExecutable = async (candidate: string): Promise<boolean> => {
    try {
      validateRemotePath(candidate);
      const ok = (await ssh.exec(`[ -x ${expandRemotePath(candidate)} ] && echo OK || true`)).trim();
      return ok === 'OK';
    } catch {
      return false;
    }
  };

  if (remoteZavorthPath) {
    if (await isExecutable(remoteZavorthPath)) {
      return remoteZavorthPath;
    }

    throw new RemoteLifecycleError(
      'runtime-not-installed',
      `The Zavorth path you set is not an executable on the remote host: "${remoteZavorthPath}". ` +
        'Check the path (it must be the full path to the `zavorth` binary on the remote, e.g. ' +
        '~/.local/bin/zavorth), or clear it to auto-detect.',
    );
  }

  const candidates: string[] = [];

  try {
    const foundZavorth = (await ssh.exec(`bash -lc ${shq('command -v zavorth')}`)).trim();

    if (foundZavorth) {
      const last = foundZavorth.split('\n').pop()?.trim();
      if (last) {
        candidates.push(last);
      }
    }
  } catch {
    void 0;
  }

  candidates.push('~/.local/bin/zavorth');
  candidates.push('/usr/local/bin/zavorth');
  candidates.push('~/.zavorth/bin/zavorth');
  candidates.push('~/.zavorth/zavorth-agent/venv/bin/zavorth');

  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }

    if (await isExecutable(candidate)) {
      return candidate;
    }
  }

  throw new RemoteLifecycleError(
    'runtime-not-installed',
    'Zavorth is not installed on the remote host (could not find a `zavorth` executable). ' +
      'Install it on the remote with:  curl -fsSL https://zavorth.ai/install.sh | sh  ' +
      '— or set the Zavorth path explicitly in the SSH connection settings.',
  );
}

export async function probeZavorthVersion(ssh: RemoteSshExecLike, zavorthPath: string): Promise<string> {
  try {
    const out = (await ssh.exec(withRemoteTimeout(`${expandRemotePath(zavorthPath)} --version 2>&1`))).trim();
    return (out.split('\n')[0] || '').trim();
  } catch {
    return '';
  }
}

export async function probeRemotePlatform(ssh: RemoteSshExecLike): Promise<{ os: string; arch: string }> {
  const out = (await ssh.exec('uname -s; uname -m')).trim().split('\n');
  const osName = (out[0] || '').trim();
  const arch = (out[1] || '').trim();

  if (!SUPPORTED_REMOTE_OS.has(osName)) {
    throw new RemoteLifecycleError(
      'unsupported-platform',
      `Unsupported remote platform "${osName || 'unknown'}". Zavorth Desktop SSH mode supports Linux, macOS, and Windows remote hosts.`,
    );
  }

  return { os: osName, arch };
}

export async function probeRemoteZavorthHome(ssh: RemoteSshExecLike): Promise<string> {
  try {
    const out = (await ssh.exec('echo "${ZAVORTH_HOME:-$HOME/.zavorth}"')).trim().split('\n').pop();
    return out || '~/.zavorth';
  } catch (cause) {
    throw new RemoteLifecycleError('transient-transport-error', 'Could not resolve the remote Zavorth home.', { cause });
  }
}

const REMOTE_UPDATE_MARKER_PROBE = String.raw`
import errno,os,re,sys
from pathlib import Path

home=Path(os.path.expanduser(sys.argv[1]))
if home.parent.name=='profiles':home=home.parent.parent
marker=home/'.zavorth-update-in-progress'
try:
    with marker.open('rb') as stream:raw=stream.read(257)
except FileNotFoundError:
    print('CLEAR');raise SystemExit
except OSError:
    print('UNCERTAIN');raise SystemExit
if len(raw)>256:
    print('UNCERTAIN');raise SystemExit
match=re.fullmatch(rb'([1-9][0-9]*)\r?\n([0-9]+)(?:\r?\n)?',raw)
if not match:
    print('UNCERTAIN');raise SystemExit
try:
    owner=int(match.group(1));lease=int(match.group(2))
    if owner<1 or owner>4294967295 or lease>9007199254740991:raise ValueError()
except ValueError:
    print('UNCERTAIN');raise SystemExit
try:
    os.kill(owner,0)
except ProcessLookupError:
    print('CLEAR')
except PermissionError:
    print('LIVE:'+str(owner))
except OSError as error:
    if error.errno==errno.ESRCH:print('CLEAR')
    elif error.errno==errno.EPERM:print('LIVE:'+str(owner))
    else:print('UNCERTAIN')
else:
    print('LIVE:'+str(owner))
`;

/**
 * Refuse normal SSH reuse/spawn while the remote install is being mutated.
 * Uses only the host's system python and raw marker bytes; every
 * uncertainty fails closed so a Desktop relaunch cannot start `serve`
 * beside an updater that survived the old app process.
 */
export async function assertRemoteInstallUpdateClear(ssh: RemoteSshExecLike, zavorthHome: string): Promise<void> {
  const home = assertSafeRemoteHome(zavorthHome);
  let observation = '';

  try {
    observation =
      String(await ssh.exec(`python3 -c ${shq(REMOTE_UPDATE_MARKER_PROBE)} ${expandRemotePath(home)}`))
        .trim()
        .split(/\r?\n/)
        .pop() || '';
  } catch (cause) {
    throw new RemoteLifecycleError(
      'update-in-progress',
      'Could not prove that the remote Zavorth install is clear for SSH startup.',
      { cause },
    );
  }

  if (observation === 'CLEAR') {
    return;
  }

  const live = /^LIVE:([1-9][0-9]*)$/.exec(observation);

  throw new RemoteLifecycleError(
    'update-in-progress',
    live
      ? `Remote Zavorth update process ${live[1]} is still running; SSH startup is paused.`
      : 'The remote Zavorth update marker is unreadable or malformed; refusing SSH startup.',
  );
}

export function parseRemoteProfileListing(text: string): string[] {
  const names = new Set<string>(['default']);

  for (const raw of String(text || '').split(/\r?\n/)) {
    const name = raw.trim();

    if (!name || name.startsWith('.') || name.endsWith('.rollback-old')) {
      continue;
    }

    if (!PROFILE_NAME_RE.test(name)) {
      continue;
    }

    names.add(name);
  }

  return ['default', ...[...names].filter((name) => name !== 'default').sort()];
}

export async function listRemoteZavorthProfiles(ssh: RemoteSshExecLike): Promise<string[]> {
  const home = assertSafeRemoteHome(await probeRemoteZavorthHome(ssh));
  const dir = expandRemotePath(`${home}/profiles`);
  let listing = '';

  try {
    listing = await ssh.exec(`if [ -d ${dir} ]; then ls -1 ${dir}; fi`);
  } catch (cause) {
    throw new RemoteLifecycleError('transient-transport-error', 'Could not list remote Zavorth profiles.', { cause });
  }

  return parseRemoteProfileListing(listing);
}

export function assertSafeRemoteHome(home: string): string {
  const value = String(home || '').trim();

  if (!/^(\/|~\/)[A-Za-z0-9._/+-]+$/.test(value) || value.includes('..')) {
    throw new RemoteLifecycleError('unsafe-path', 'Unsafe remote Zavorth home.');
  }

  return value.replace(/\/+$/, '');
}

export function remoteInstallRoot(home: string): string {
  const value = assertSafeRemoteHome(home);
  const profile = value.match(/^(.*)\/profiles\/[^/]+$/);

  return profile?.[1] ?? value;
}

export async function readLockfile(ssh: RemoteSshExecLike, ownershipId: string): Promise<LockfileRead> {
  const lpath = lockfilePath(ownershipId);
  let raw: string;

  try {
    raw = await ssh.exec(`if [ ! -e ${expandRemotePath(lpath)} ]; then exit 0; fi; cat ${expandRemotePath(lpath)}`);
  } catch (cause) {
    throw new RemoteLifecycleError('transient-transport-error', 'Could not read the SSH backend ownership record.', {
      cause,
    });
  }

  const text = String(raw || '').trim();

  if (!text) {
    return null;
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return lockfileSkew('unparseable-json');
  }

  if (!parsed || typeof parsed !== 'object') {
    return lockfileSkew('non-object');
  }

  const record = parsed as Record<string, unknown>;

  if (record.schemaVersion !== LOCKFILE_SCHEMA_VERSION) {
    return lockfileSkew(`schema-version ${JSON.stringify(record.schemaVersion ?? null)}`);
  }

  const pid = record.pid;
  const port = record.port;

  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0 || pid > 4194304) {
    return lockfileSkew('malformed-pid');
  }

  // port 0 = spawn-in-progress record (written before readiness); valid
  // ownership proof for cleanup, but never reusable.
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 0 || port > 65535) {
    return lockfileSkew('malformed-port');
  }

  if (record.ownershipId !== ownershipId || !/^[0-9a-f]{16}$/.test(String(record.spawnNonce || ''))) {
    return lockfileSkew('ownership-mismatch');
  }

  if (!/^[0-9a-f]{32}$/.test(String(record.tokenFingerprint || ''))) {
    return lockfileSkew('malformed-token-fingerprint');
  }

  if (record.protocolVersion !== PROTOCOL_VERSION) {
    // Fully validated ownership from a protocol-incompatible build of our
    // own lineage: not reusable and hidden, routing connect() to a respawn.
    return null;
  }

  if (record.logPath !== spawnLogPath(ownershipId, String(record.spawnNonce))) {
    return lockfileSkew('log-path-mismatch');
  }

  for (const field of ['profile', 'zavorthPath', 'zavorthHome', 'logPath', 'startedAt'] as const) {
    if (typeof record[field] !== 'string' || (record[field] as string).length > 1024) {
      return lockfileSkew(`malformed-field ${field}`);
    }
  }

  if (
    record.creationTime !== undefined &&
    (typeof record.creationTime !== 'string' || !/^(?:linux:[0-9]+|darwin:[A-Za-z0-9 :+-]+)$/.test(record.creationTime))
  ) {
    return null;
  }

  return record as unknown as RemoteLockRecord;
}

export async function writeLockfile(ssh: RemoteSshExecLike, ownershipId: string, lock: RemoteLockRecord): Promise<void> {
  const directory = ownershipDirectory(ownershipId);
  const lpath = lockfilePath(ownershipId);
  const temporaryPath = `${directory}/.${crypto.randomBytes(8).toString('hex')}.lock.tmp`;
  const json = JSON.stringify({ ...lock, schemaVersion: LOCKFILE_SCHEMA_VERSION });
  await ssh.exec(
    `umask 077 && mkdir -p ${expandRemotePath(directory)} && ` +
      `printf '%s' ${shq(json)} > ${expandRemotePath(temporaryPath)} && ` +
      `mv -f ${expandRemotePath(temporaryPath)} ${expandRemotePath(lpath)}`,
  );
}

export async function removeLockfile(ssh: RemoteSshExecLike, ownershipId: string): Promise<void> {
  const lpath = lockfilePath(ownershipId);

  try {
    await ssh.exec(`rm -f ${expandRemotePath(lpath)}`);
  } catch {
    void 0;
  }
}

const PROBE_VERDICT_ATTEMPTS = 3;
const PROBE_VERDICT_RETRY_MS = 500;

/**
 * Liveness/ownership probes print exactly one sentinel. An exec resolving
 * with neither (channel died mid-teardown) is indeterminate, not the
 * negative verdict: retry a short window, then fail closed transient so
 * callers keep the ownership record.
 */
async function execProbeVerdict(
  ssh: RemoteSshExecLike,
  command: string,
  sentinels: readonly string[],
  failureMessage: string,
): Promise<string> {
  for (let attempt = 0; attempt < PROBE_VERDICT_ATTEMPTS; attempt += 1) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, PROBE_VERDICT_RETRY_MS));
    }

    let out: string;

    try {
      out = String((await ssh.exec(command)) || '').trim();
    } catch (cause) {
      throw new RemoteLifecycleError('transient-transport-error', failureMessage, { cause });
    }

    if (sentinels.includes(out)) {
      return out;
    }
  }

  throw new RemoteLifecycleError('transient-transport-error', failureMessage);
}

export async function remotePidAlive(ssh: RemoteSshExecLike, pid: number): Promise<boolean> {
  if (!pid || !Number.isInteger(Number(pid))) {
    return false;
  }

  const verdict = await execProbeVerdict(
    ssh,
    `kill -0 ${Number(pid)} 2>/dev/null && echo ALIVE || echo DEAD`,
    ['ALIVE', 'DEAD'],
    'Could not verify the SSH backend process.',
  );

  return verdict === 'ALIVE';
}

/**
 * Stable kernel process-start identity fencing a later managed-update
 * termination against PID recycling. Failure is '' so SSH mode stays
 * compatible on unusual POSIX hosts, but managed update then refuses to
 * kill that unproved serve.
 */
export async function remoteProcessCreationTime(ssh: RemoteSshExecLike, pid: number): Promise<string> {
  if (!pid || !Number.isInteger(Number(pid))) {
    return '';
  }

  const script =
    'import subprocess,sys\n' +
    `pid=${Number(pid)}\n` +
    'value=""\n' +
    'if sys.platform.startswith("linux"):\n' +
    ' try:\n' +
    '  raw=open(f"/proc/{pid}/stat","r",encoding="ascii").read()\n' +
    '  fields=raw[raw.rfind(")")+2:].split()\n' +
    '  value="linux:"+fields[19]\n' +
    ' except (OSError,IndexError,UnicodeError):pass\n' +
    'elif sys.platform=="darwin":\n' +
    ' try:\n' +
    '  started=subprocess.check_output(["ps","-o","lstart=","-p",str(pid)],text=True).strip()\n' +
    '  if started:value="darwin:"+started\n' +
    ' except (OSError,subprocess.CalledProcessError):pass\n' +
    'print(value)';

  try {
    const value = String(await ssh.exec(`python3 -c ${shq(script)}`)).trim();
    return /^(?:linux:[0-9]+|darwin:[A-Za-z0-9 :+-]+)$/.test(value) ? value : '';
  } catch {
    return '';
  }
}

/** A pid is "provably ours" only if its remote cmdline carries our dashboard args. */
export async function pidIsOurDashboard(
  ssh: RemoteSshExecLike,
  pid: number,
  spawnNonce: string,
  zavorthPath = '',
  zavorthHome = '',
  ownershipId = '',
  profile = '',
): Promise<boolean> {
  void zavorthHome;
  if (!pid || !/^[0-9a-f]{16}$/.test(String(spawnNonce || '')) || !zavorthPath) {
    return false;
  }

  const script =
    'import os,shlex,subprocess,sys\n' +
    `pid=${Number(pid)}\n` +
    `expected=os.path.expanduser(${shq(zavorthPath)})\n` +
    'expected_entries={expected}\n' +
    `expected_token=os.path.expanduser(${shq(ownershipId ? spawnTokenPath(ownershipId, spawnNonce) : '')})\n` +
    `expected_profile=${shq(profile)}\n` +
    `nonce=${shq(spawnNonce)}\n` +
    'try:\n' +
    ' raw=open(f"/proc/{pid}/cmdline","rb").read()\n' +
    ' args=[x.decode("utf-8","surrogateescape") for x in raw.split(b"\\0") if x]\n' +
    'except OSError:\n' +
    ' try:\n' +
    '  line=subprocess.check_output(["ps","-ww","-o","command=","-p",str(pid)],text=True).strip()\n' +
    ' except subprocess.CalledProcessError:\n' +
    '  print("FOREIGN");sys.exit(0)\n' +
    ' args=shlex.split(line)\n' +
    'ok=False\n' +
    'try:\n' +
    ' serve=args.index("serve")\n' +
    ' owner=args.index("--ssh-owner-nonce",serve+1)\n' +
    ' token=args.index("--ssh-session-token-file",serve+1) if expected_token else -1\n' +
    ' isolated=args.index("--isolated",serve+1)\n' +
    ' profile_arg=args.index("--profile") if expected_profile else -1\n' +
    ' serve_count=args.count("serve")\n' +
    ' owner_count=args.count("--ssh-owner-nonce")\n' +
    ' token_count=args.count("--ssh-session-token-file")\n' +
    ' isolated_count=args.count("--isolated")\n' +
    ' profile_count=args.count("--profile")\n' +
    ' direct=args[0] in expected_entries\n' +
    ' python_entry=len(args)>1 and args[1] in expected_entries and os.path.basename(args[0]).startswith("python")\n' +
    ' token_ok=not expected_token or args[token+1]==expected_token\n' +
    ' isolated_ok=isolated_count==1 and isolated>serve\n' +
    ' profile_ok=(profile_count==1 and profile_arg<serve and args[profile_arg+1]==expected_profile) if expected_profile else profile_count==0\n' +
    ' spawn_proof=bool(expected_token) and owner_count==1 and token_count==1 and token_ok and profile_ok\n' +
    ' ok=(direct or python_entry or spawn_proof) and serve_count==1 and isolated_ok and owner_count==1 and args[owner+1]==nonce and token_ok and profile_ok\n' +
    'except (ValueError,IndexError):pass\n' +
    'print("OWNED" if ok else "FOREIGN")';

  const verdict = await execProbeVerdict(
    ssh,
    `python3 -c ${shq(script)}`,
    ['OWNED', 'FOREIGN'],
    'Could not verify SSH backend process ownership.',
  );

  return verdict === 'OWNED';
}

/** Kill the stale dashboard ONLY if provably ours, then drop the lockfile. */
export async function cleanupStale(
  ssh: RemoteSshExecLike,
  ownershipId: string,
  lock: RemoteLockRecord | LockfileSkew | null,
  pidAlive = true,
): Promise<void> {
  if (isLockfileSkew(lock)) {
    return;
  }

  if (
    pidAlive &&
    lock &&
    (await pidIsOurDashboard(ssh, lock.pid, lock.spawnNonce, lock.zavorthPath, lock.zavorthHome, ownershipId, lock.profile))
  ) {
    try {
      await ssh.exec(
        `kill ${Number(lock.pid)} && ` +
          `i=0; while kill -0 ${Number(lock.pid)} 2>/dev/null; do ` +
          `i=$((i+1)); [ "$i" -ge 50 ] && exit 1; sleep 0.1; done`,
      );
    } catch {
      try {
        await ssh.exec(
          `kill -9 ${Number(lock.pid)} 2>/dev/null; ` +
            `i=0; while kill -0 ${Number(lock.pid)} 2>/dev/null; do ` +
            `i=$((i+1)); [ "$i" -ge 20 ] && exit 1; sleep 0.1; done`,
        );
      } catch (cause) {
        throw new RemoteLifecycleError('transient-transport-error', 'Could not terminate the stale SSH backend.', {
          cause,
        });
      }
    }
  }

  const expectedLogPath = lock && 'spawnNonce' in lock && lock.spawnNonce ? spawnLogPath(ownershipId, lock.spawnNonce) : '';

  if (lock && 'logPath' in lock && lock.logPath === expectedLogPath) {
    try {
      await ssh.exec(`rm -f ${expandRemotePath(lock.logPath)}`);
    } catch {
      void 0;
    }
  }

  await removeLockfile(ssh, ownershipId);
}

/**
 * Normal disconnect (quit, connection switch): kill only a provably-owned
 * serve --isolated and drop our lockfile. Closing the SSH transport alone
 * is not enough — spawn detaches, so the backend reparents to pid 1.
 */
export async function disconnect(ssh: RemoteSshExecLike | null | undefined, ownershipId: string): Promise<void> {
  if (!ssh || !ownershipId) {
    return;
  }

  const lock = await readLockfile(ssh, ownershipId);

  if (!lock || isLockfileSkew(lock)) {
    return;
  }

  const pidAlive = await remotePidAlive(ssh, lock.pid);
  await cleanupStale(ssh, ownershipId, lock, pidAlive);
}

export interface ManagedUpdateExpectedScope {
  ownershipId: string;
  pid: number;
  spawnNonce: string;
  startedAt: string;
  creationTime: string;
  profile: string;
  zavorthPath: string;
  zavorthHome: string;
}

function lockMatchesManagedUpdateScope(lock: RemoteLockRecord, expected: ManagedUpdateExpectedScope): boolean {
  return Boolean(
    lock &&
      expected &&
      lock.ownershipId === expected.ownershipId &&
      lock.pid === expected.pid &&
      lock.spawnNonce === expected.spawnNonce &&
      lock.startedAt === expected.startedAt &&
      lock.creationTime === expected.creationTime &&
      lock.profile === expected.profile &&
      lock.zavorthPath === expected.zavorthPath &&
      lock.zavorthHome === expected.zavorthHome,
  );
}

function buildOwnedTerminationCommand(lock: RemoteLockRecord, ownershipId: string): string {
  const pid = Number(lock.pid);
  const py = (value: unknown): string => JSON.stringify(String(value ?? ''));
  const expectedToken = spawnTokenPath(ownershipId, lock.spawnNonce);

  const script = `
import os,select,shlex,signal,subprocess,sys,time
pid=${pid}
expected_creation=${py(lock.creationTime)}
expected_path=os.path.expanduser(${py(lock.zavorthPath)})
expected_entries={expected_path}
expected_token=os.path.expanduser(${py(expectedToken)})
expected_profile=${py(lock.profile)}
nonce=${py(lock.spawnNonce)}

def creation():
 if sys.platform.startswith("linux"):
  try:
   raw=open(f"/proc/{pid}/stat","r",encoding="ascii").read()
   return "linux:"+raw[raw.rfind(")")+2:].split()[19]
  except (OSError,IndexError,UnicodeError):return ""
 if sys.platform=="darwin":
  try:
   value=subprocess.check_output(["ps","-o","lstart=","-p",str(pid)],text=True).strip()
   return "darwin:"+value if value else ""
  except (OSError,subprocess.CalledProcessError):return ""
 return ""

def argv():
 try:
  raw=open(f"/proc/{pid}/cmdline","rb").read()
  return [part.decode("utf-8","surrogateescape") for part in raw.split(b"\\0") if part]
 except OSError:
  try:return shlex.split(subprocess.check_output(["ps","-ww","-o","command=","-p",str(pid)],text=True).strip())
  except (OSError,subprocess.CalledProcessError,ValueError):return []

def identity_before_signal():
 if sys.platform=="darwin":
  try:
   line=subprocess.check_output(["ps","-ww","-p",str(pid),"-o","lstart=","-o","command="],text=True).strip()
   prefix=expected_creation.removeprefix("darwin:")
   if not prefix or not line.startswith(prefix):return "",[]
   return "darwin:"+prefix,shlex.split(line[len(prefix):].strip())
  except (OSError,subprocess.CalledProcessError,ValueError):return "",[]
 return creation(),argv()

def owned(args):
 try:
  serve=args.index("serve")
  owner=args.index("--ssh-owner-nonce",serve+1)
  token=args.index("--ssh-session-token-file",serve+1)
  isolated=args.index("--isolated",serve+1)
  profile_arg=args.index("--profile") if expected_profile else -1
  direct=args[0] in expected_entries
  python_entry=len(args)>1 and args[1] in expected_entries and os.path.basename(args[0]).startswith("python")
  profile_ok=(args.count("--profile")==1 and profile_arg<serve and args[profile_arg+1]==expected_profile) if expected_profile else args.count("--profile")==0
  return ((direct or python_entry or (args[token+1]==expected_token and profile_ok)) and
          args.count("serve")==1 and args.count("--ssh-owner-nonce")==1 and
          args.count("--ssh-session-token-file")==1 and args.count("--isolated")==1 and
          isolated>serve and args[owner+1]==nonce and args[token+1]==expected_token and profile_ok)
 except (ValueError,IndexError):return False

pidfd=None
if sys.platform.startswith("linux"):
 if not hasattr(os,"pidfd_open") or not hasattr(signal,"pidfd_send_signal"):
  print("UNAVAILABLE");sys.exit(2)
 try:pidfd=os.pidfd_open(pid,0)
 except ProcessLookupError:print("ALREADY_STOPPED");sys.exit(0)
 except (OSError,PermissionError):print("UNAVAILABLE");sys.exit(2)

try:
 live_creation,live_args=identity_before_signal()
 if live_creation!=expected_creation or not owned(live_args):
  print("REFUSED");sys.exit(3)
 if (sys.platform=="darwin"):
  print("DARWIN_UNAVAILABLE");sys.exit(2)
 try:
  if pidfd is not None:signal.pidfd_send_signal(pidfd,signal.SIGTERM)
  else:os.kill(pid,signal.SIGTERM)
 except ProcessLookupError:print("ALREADY_STOPPED");sys.exit(0)
 if pidfd is not None:
  poller=select.poll();poller.register(pidfd,select.POLLIN)
  if not poller.poll(10000):print("TIMEOUT");sys.exit(4)
 else:
  deadline=time.monotonic()+10
  while time.monotonic()<deadline:
   try:os.kill(pid,0)
   except ProcessLookupError:break
   except PermissionError:print("UNAVAILABLE");sys.exit(2)
   time.sleep(.1)
  else:print("TIMEOUT");sys.exit(4)
 print("TERMINATED")
finally:
 if pidfd is not None:os.close(pidfd)
`.trim();

  return `python3 -c ${shq(script)}`;
}

/**
 * The updater's marker mutex: keep the same descriptor locked while the
 * remote shell checks the marker, spawns the backend, and publishes its
 * initial lockfile. mutexPath is expandRemotePath() output — embedded raw
 * so $HOME expands remotely.
 */
export function withRemoteUpdateMutex(command: string, mutexPath: string): string {
  const script = `
import fcntl,os,subprocess,sys
mutex_path=sys.argv[1]
payload=sys.argv[2]
parent=os.path.dirname(mutex_path)
if parent:os.makedirs(parent,exist_ok=True)
fd=os.open(mutex_path,os.O_RDWR|os.O_CREAT|os.O_CLOEXEC,0o600)
fcntl.flock(fd,fcntl.LOCK_EX)
result=None
try:
 result=subprocess.run(["sh","-c",payload,"zavorth-update-mutex",str(fd)],pass_fds=(fd,),check=False)
finally:
 os.close(fd)
sys.exit(result.returncode if result is not None else 1)
`.trim();

  return `python3 -c ${shq(script)} ${mutexPath} ${shq(command)}`;
}

/**
 * Stop one Desktop-owned POSIX serve before an install update. Stricter
 * than stale cleanup: re-reads the record, compares PID + kernel creation
 * identity + argv nonce immediately before signaling, and refuses on any
 * absence, replacement, or uncertainty. The lock is intentionally left
 * behind for the post-update reconnect to reclaim.
 */
export async function terminateOwnedDashboardForUpdate(
  ssh: RemoteSshExecLike,
  expected: ManagedUpdateExpectedScope,
): Promise<{ pid: number; terminated: boolean; alreadyStopped: boolean }> {
  const ownershipId = validateOwnershipId(expected?.ownershipId ?? '');

  if (!expected?.creationTime) {
    throw new RemoteLifecycleError(
      'ownership-changed',
      'The remote POSIX serve has no process creation-time proof.',
    );
  }

  let lock = await readLockfile(ssh, ownershipId);

  if (!lock || isLockfileSkew(lock) || !lockMatchesManagedUpdateScope(lock, expected)) {
    throw new RemoteLifecycleError(
      'ownership-changed',
      'The remote POSIX ownership record changed before the managed update.',
    );
  }

  if (!(await remotePidAlive(ssh, lock.pid))) {
    return { pid: lock.pid, terminated: false, alreadyStopped: true };
  }

  if ((await remoteProcessCreationTime(ssh, lock.pid)) !== lock.creationTime) {
    throw new RemoteLifecycleError(
      'ownership-changed',
      'The remote POSIX PID creation time no longer matches its ownership record.',
    );
  }

  if (
    !(await pidIsOurDashboard(ssh, lock.pid, lock.spawnNonce, lock.zavorthPath, lock.zavorthHome, ownershipId, lock.profile))
  ) {
    throw new RemoteLifecycleError(
      'foreign-backend',
      'Refusing to terminate a remote process whose Desktop ownership is unproven.',
    );
  }

  lock = await readLockfile(ssh, ownershipId);

  if (!lock || isLockfileSkew(lock) || !lockMatchesManagedUpdateScope(lock, expected)) {
    throw new RemoteLifecycleError(
      'ownership-changed',
      'The remote POSIX ownership record changed during process verification.',
    );
  }

  if (
    (await remoteProcessCreationTime(ssh, lock.pid)) !== lock.creationTime ||
    !(await pidIsOurDashboard(ssh, lock.pid, lock.spawnNonce, lock.zavorthPath, lock.zavorthHome, ownershipId, lock.profile))
  ) {
    throw new RemoteLifecycleError(
      'ownership-changed',
      'The remote POSIX process identity changed during managed update drain.',
    );
  }

  try {
    const result = String(await ssh.exec(buildOwnedTerminationCommand(lock, ownershipId))).trim();

    if (result === 'ALREADY_STOPPED') {
      return { pid: lock.pid, terminated: false, alreadyStopped: true };
    }

    if (result !== 'TERMINATED') {
      const kind =
        result === 'REFUSED' || result === 'DARWIN_UNAVAILABLE' ? 'ownership-changed' : 'transient-transport-error';
      const message =
        result === 'REFUSED'
          ? 'The remote POSIX process identity changed at the signal boundary.'
          : result === 'DARWIN_UNAVAILABLE'
            ? 'Darwin cannot atomically bind a signal to the verified PID; refusing termination.'
            : 'The remote POSIX signal boundary was unavailable.';
      throw new RemoteLifecycleError(kind, message);
    }
  } catch (cause) {
    if (cause instanceof RemoteLifecycleError && cause.kind === 'ownership-changed') {
      throw cause;
    }
    throw new RemoteLifecycleError('transient-transport-error', 'Could not terminate the Desktop-owned remote serve for update.', {
      cause,
    });
  }

  return { pid: lock.pid, terminated: true, alreadyStopped: false };
}

export interface SpawnCommandOptions {
  spawnNonce?: string;
  tokenFilePath?: string;
  logPath: string;
  zavorthHome?: string;
  guestOnboarding?: boolean;
  ownershipId?: string;
  reservationNonce?: string;
  lockMetadata?: Omit<RemoteLockRecord, 'pid'> & { pid?: number };
}

/**
 * Detach so the backend survives the SSH channel closing. The marker probe,
 * ownership reservation, process creation, and initial lockfile publication
 * are one remote command under the update mutex: a second Desktop process
 * can never observe an empty lock and spawn before this one records its PID.
 */
export function buildSpawnCommand(zavorthPath: string, profile: string, opts: SpawnCommandOptions): string {
  const zavorthBinary = expandRemotePath(zavorthPath);
  const profileArgs = profile ? `--profile ${shq(profile)} ` : '';
  const logPath = expandRemotePath(opts.logPath);
  const tokenFilePath = opts.tokenFilePath;
  const tokenArg = tokenFilePath ? ` --ssh-session-token-file ${expandRemotePath(tokenFilePath)}` : '';
  const ownerArg = opts.spawnNonce ? ` --ssh-owner-nonce ${validateSpawnNonce(opts.spawnNonce)}` : '';
  const subCmd = `serve --isolated --host 127.0.0.1 --port 0${tokenArg}${ownerArg}`;
  const marker = expandRemotePath(`${remoteInstallRoot(opts.zavorthHome || '~/.zavorth')}/.zavorth-update-in-progress`);
  const updateMutex = expandRemotePath(
    `${remoteInstallRoot(opts.zavorthHome || '~/.zavorth')}/.zavorth-update-in-progress.mutex`,
  );

  const markerClear =
    `marker_clear() { if [ ! -e ${marker} ]; then return 0; fi; ` +
    `if [ ! -r ${marker} ]; then return 1; fi; ` +
    `owner=$(IFS= read -r owner < ${marker} && printf '%s' "$owner"); ` +
    `case "$owner" in ''|*[!0-9]*) return 1;; esac; if kill -0 "$owner" 2>/dev/null; then return 1; fi; return 0; }`;

  const dashCmd =
    `ulimit -n ${REMOTE_NOFILE_SOFT_LIMIT} 2>/dev/null || true; ` +
    `exec env ZAVORTH_DESKTOP=1${opts.guestOnboarding === true ? ' ZAVORTH_GUEST_ONBOARDING=1' : ''} ${zavorthBinary} ${profileArgs}${subCmd}`;

  const detachedShell = `eval "exec $1>&-"; ${dashCmd} </dev/null >> ${logPath} 2>&1 & echo $!`;
  const detachedSpawn = `child=$("$(command -v setsid || echo nohup)" sh -c ${shq(detachedShell)} zavorth-update-child "$1" & echo $!)`;

  if (!opts.ownershipId || !opts.lockMetadata) {
    return withRemoteUpdateMutex(
      `${markerClear}; marker_clear || exit 75; ` +
        `mkdir -p "$(dirname ${logPath})" && ` +
        `${detachedSpawn}; ` +
        `marker_clear || { kill "$child" 2>/dev/null || true; wait "$child" 2>/dev/null || true; exit 75; }; echo "$child"`,
      updateMutex,
    );
  }

  const reservation = expandRemotePath(connectReservationPath(opts.ownershipId));
  const lockPath = expandRemotePath(lockfilePath(opts.ownershipId));
  const tokenPath = tokenFilePath ? expandRemotePath(tokenFilePath) : '';
  const ownerPath = `${reservation}/owner`;
  const metadata = JSON.stringify({ schemaVersion: LOCKFILE_SCHEMA_VERSION, ...opts.lockMetadata, pid: '__PID__' });
  const reservationNonce = validateSpawnNonce(opts.reservationNonce || crypto.randomBytes(8).toString('hex'));

  return withRemoteUpdateMutex(
    `umask 077 && mkdir -p "$(dirname ${reservation})"; ` +
      `reservation=${reservation}; lock=${lockPath}; owner_file=${ownerPath}; ` +
      `reservation_nonce=${shq(reservationNonce)}; ` +
      `i=0; while ! mkdir "$reservation" 2>/dev/null; do ` +
      `owner_data=$(cat "$owner_file" 2>/dev/null || true); owner_pid=${'${owner_data%%:*}'}; ` +
      `case "$owner_pid" in ''|*[!0-9]*) ;; *) kill -0 "$owner_pid" 2>/dev/null || { rm -rf "$reservation"; continue; };; esac; ` +
      `i=$((i+1)); [ "$i" -ge 600 ] && exit 75; sleep 0.05; done; ` +
      `printf '%s:%s' "$$" "$reservation_nonce" > "$owner_file"; ` +
      `trap 'rm -rf "$reservation"' EXIT; ` +
      `if [ -f "$lock" ]; then ` +
      `existing_pid=$(sed -n 's/.*"pid":\\([0-9][0-9]*\\).*/\\1/p' "$lock" | head -n 1); ` +
      `case "$existing_pid" in ''|*[!0-9]*) rm -f "$lock";; *) ` +
      `if kill -0 "$existing_pid" 2>/dev/null; then ${tokenPath ? `rm -f ${tokenPath}; ` : ''}printf EXISTING; exit 0; fi; rm -f "$lock";; esac; fi; ` +
      `${markerClear}; marker_clear || exit 75; mkdir -p "$(dirname ${logPath})" && ` +
      `${detachedSpawn}; ` +
      `marker_clear || { kill "$child" 2>/dev/null || true; wait "$child" 2>/dev/null || true; exit 75; }; ` +
      `lock_json=$(printf '%s' ${shq(metadata)} | sed "s/__PID__/\${child}/"); ` +
      `temporary_lock="\${lock}.${reservationNonce}.tmp"; ` +
      `printf '%s' "$lock_json" > "$temporary_lock" && mv -f "$temporary_lock" "$lock" || { kill "$child" 2>/dev/null || true; wait "$child" 2>/dev/null || true; exit 76; }; ` +
      `echo "$child"`,
    updateMutex,
  );
}

export async function remoteSupportsSshOwnership(ssh: RemoteSshExecLike, zavorthPath: string): Promise<boolean> {
  const zavorthBinary = expandRemotePath(zavorthPath);

  // The watchdog wraps the inner `serve --help` so the hung CLI is its direct
  // child. The `$( (` space is load-bearing: without it the shell parses
  // `$((` as arithmetic expansion.
  const out = await ssh.exec(
    `help="$( ${withRemoteTimeout(`${zavorthBinary} serve --help 2>&1`)} )"; ` +
      `printf '%s' "$help" | grep -q ssh-session-token-file && ` +
      `printf '%s' "$help" | grep -q ssh-owner-nonce && echo YES || echo NO`,
  );

  return String(out || '')
    .trim()
    .endsWith('YES');
}

export async function scrapeReadyPort(
  ssh: RemoteSshExecLike,
  logPath: string,
  options: { timeoutMs?: number; isAlive?: () => Promise<boolean>; signal?: AbortSignal } = {},
): Promise<number> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_READY_TIMEOUT_MS;
  const deadline = Date.now() + timeoutMs;
  const remoteLog = expandRemotePath(logPath);

  while (Date.now() < deadline) {
    assertBootstrapNotSuperseded(options.signal);

    if (options.isAlive && !(await options.isAlive())) {
      throw new RemoteLifecycleError('spawn-failed', 'Remote dashboard process exited before announcing its port.');
    }

    let tail = '';

    try {
      tail = await ssh.exec(`cat ${remoteLog} 2>/dev/null || true`);
    } catch {
      tail = '';
    }

    const match = READY_RE.exec(String(tail || ''));

    if (match) {
      const portText = match[1] ?? match[2] ?? match[3];
      const port = portText ? Number.parseInt(portText, 10) : Number.NaN;
      if (Number.isInteger(port) && port > 0) {
        return port;
      }
    }

    await new Promise((resolve) => setTimeout(resolve, READY_POLL_INTERVAL_MS));
  }

  throw new RemoteLifecycleError(
    'ready-timeout',
    `Timed out waiting for the remote dashboard to announce its port (${timeoutMs}ms).`,
  );
}

export async function spawnRemoteDashboard(
  ssh: RemoteSshExecLike,
  args: {
    zavorthPath: string;
    profile: string;
    token: string;
    ownershipId: string;
    zavorthHome?: string;
    guestOnboarding?: boolean;
    assertInstallClear?: () => Promise<void>;
  },
): Promise<{ existing: true } | { pid: number; spawnNonce: string; logPath: string; tokenFilePath: string }> {
  const { zavorthPath, profile, token, ownershipId, zavorthHome = '~/.zavorth', guestOnboarding = false } = args;
  const assertInstallClear = args.assertInstallClear ?? (async () => undefined);

  if (!(await remoteSupportsSshOwnership(ssh, zavorthPath))) {
    throw new RemoteLifecycleError(
      'update-required',
      'The remote Zavorth install does not support --ssh-session-token-file and --ssh-owner-nonce. ' +
        'Update Zavorth on the remote host to continue using Desktop SSH mode.',
    );
  }

  const spawnNonce = crypto.randomBytes(8).toString('hex');
  const tokenFilePath = spawnTokenPath(ownershipId, spawnNonce);
  const logPath = spawnLogPath(ownershipId, spawnNonce);

  const tokenUploadPy =
    'import os,sys,stat\n' +
    `p=os.path.expanduser(${shq(tokenFilePath)})\n` +
    'd=os.path.dirname(p)\n' +
    'n=os.path.basename(p)\n' +
    'os.makedirs(d,mode=0o700,exist_ok=True)\n' +
    'df=os.O_RDONLY|getattr(os,"O_DIRECTORY",0)|getattr(os,"O_NOFOLLOW",0)\n' +
    'dd=os.open(d,df)\n' +
    'try:\n' +
    ' s=os.fstat(dd)\n' +
    ' if not stat.S_ISDIR(s.st_mode):raise SystemExit("unsafe token directory")\n' +
    ' if hasattr(os,"getuid") and s.st_uid!=os.getuid():raise SystemExit("token directory owner mismatch")\n' +
    ' if (s.st_mode&0o777)!=0o700:os.fchmod(dd,0o700)\n' +
    ' fl=os.O_WRONLY|os.O_CREAT|os.O_EXCL|getattr(os,"O_NOFOLLOW",0)\n' +
    ' now=__import__("time").time()\n' +
    ' for stale in os.listdir(dd):\n' +
    '  if stale.endswith(".token") and len(stale)==22:\n' +
    '   try:\n' +
    '    ss=os.stat(stale,dir_fd=dd,follow_symlinks=False)\n' +
    '    if stat.S_ISREG(ss.st_mode) and now-ss.st_mtime>3600:os.unlink(stale,dir_fd=dd)\n' +
    '   except OSError:pass\n' +
    ' fd=os.open(n,fl,0o600,dir_fd=dd)\n' +
    ' try:os.write(fd,sys.stdin.buffer.read())\n' +
    ' except BaseException:\n' +
    '  try:os.unlink(n,dir_fd=dd)\n' +
    '  except OSError:pass\n' +
    '  raise\n' +
    ' finally:os.close(fd)\n' +
    'finally:os.close(dd)';

  try {
    await ssh.exec(`python3 -c ${shq(tokenUploadPy)}`, { stdinData: token });
  } catch (error) {
    try {
      await ssh.exec(`rm -f ${expandRemotePath(tokenFilePath)}`);
    } catch {
      void 0;
    }
    throw error;
  }

  let out: string;

  try {
    await assertInstallClear();
    out = await ssh.exec(
      buildSpawnCommand(zavorthPath, profile, {
        spawnNonce,
        tokenFilePath,
        logPath,
        zavorthHome,
        guestOnboarding,
        ownershipId,
        reservationNonce: spawnNonce,
        lockMetadata: {
          ownershipId,
          spawnNonce,
          port: 0,
          profile,
          zavorthPath,
          zavorthHome,
          logPath,
          tokenFingerprint: fingerprintToken(token),
          protocolVersion: PROTOCOL_VERSION,
          startedAt: new Date().toISOString(),
        },
      }),
    );
  } catch (error) {
    try {
      await ssh.exec(`rm -f ${expandRemotePath(tokenFilePath)}`);
    } catch {
      void 0;
    }
    throw error;
  }

  const outputLines = String(out || '')
    .trim()
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (outputLines.at(-1) === 'EXISTING') {
    return { existing: true };
  }

  const pid = Number.parseInt(outputLines.at(-1) ?? '', 10);

  if (!Number.isInteger(pid) || pid <= 0) {
    try {
      await ssh.exec(`rm -f ${expandRemotePath(tokenFilePath)}`);
    } catch {
      void 0;
    }

    throw new RemoteLifecycleError('spawn-failed', 'Failed to launch the remote dashboard (no pid returned).');
  }

  return { pid, spawnNonce, logPath, tokenFilePath };
}

async function cancelForwardSafe(deps: RemoteLifecycleDeps, localPort: number, remotePort: number): Promise<void> {
  if (typeof deps.cancelForward !== 'function') {
    return;
  }

  try {
    await deps.cancelForward(localPort, remotePort);
  } catch {
    void 0;
  }
}

export function isForwardBindCollision(error: unknown): boolean {
  return /address already in use|cannot listen to port|bind.*failed/i.test(
    String((error as { message?: unknown })?.message || error || ''),
  );
}

export async function openForward(deps: RemoteLifecycleDeps, remotePort: number, attempts = 3): Promise<number> {
  let lastError: unknown;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const localPort = await deps.pickLocalPort();

    try {
      await deps.forward(localPort, remotePort);
      return localPort;
    } catch (error) {
      lastError = error;

      if (!isForwardBindCollision(error) || attempt === attempts - 1) {
        throw error;
      }
    }
  }

  throw lastError;
}

export async function adoptOwnedServedToken(
  adoptServedToken: RemoteLifecycleDeps['adoptServedToken'],
  baseUrl: string,
  expectedToken: string,
  ssh: RemoteSshExecLike,
  pid: number,
  label: string,
): Promise<string> {
  const token = await adoptServedToken(baseUrl, expectedToken, {
    childAlive: () => true,
    label,
  });

  if (!(await remotePidAlive(ssh, pid))) {
    throw new RemoteLifecycleError(
      token === expectedToken ? 'spawn-failed' : 'foreign-backend',
      `${label} exited while its served token was being resolved.`,
    );
  }

  return token;
}

async function waitForRemoteSpawnCompletion(
  ssh: RemoteSshExecLike,
  ownershipId: string,
  timeoutMs: number,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const lock = await readLockfile(ssh, ownershipId);

    if (!lock) {
      return false;
    }

    if (!isLockfileSkew(lock) && lock.port > 0) {
      return true;
    }

    await new Promise((resolve) => setTimeout(resolve, READY_POLL_INTERVAL_MS));
  }

  throw new RemoteLifecycleError(
    'spawn-failed',
    'Timed out waiting for the concurrent SSH connection to publish its backend.',
  );
}

/**
 * Establish (or reuse) a remote dashboard and a tunnel to it. Returns the
 * connection descriptor { baseUrl, token, tokenFingerprint, remotePort,
 * localPort, pid, reused, platform, … }.
 */
export async function connect(deps: RemoteLifecycleDeps): Promise<RemoteDashboardConnection> {
  const {
    ssh,
    profile = '',
    remoteZavorthPath = '',
    ownershipId,
    waitForZavorth,
    probeReuseProof,
    adoptServedToken,
    readyTimeoutMs = DEFAULT_READY_TIMEOUT_MS,
    guestOnboarding = false,
    signal,
  } = deps;

  const log = (message: string): void => deps.rememberLog?.(`[ssh-lifecycle] ${message}`);

  assertBootstrapNotSuperseded(signal);
  const platform = deps.platform ?? (await probeRemotePlatform(ssh));
  log(`remote platform ${platform.os}/${platform.arch}`);
  const zavorthHome = await probeRemoteZavorthHome(ssh);
  await assertRemoteInstallUpdateClear(ssh, zavorthHome);
  const zavorthPath = await locateZavorth(ssh, remoteZavorthPath);
  log(`located zavorth at ${zavorthPath}`);
  const zavorthVersion = await probeZavorthVersion(ssh, zavorthPath);

  if (zavorthVersion) {
    log(`remote zavorth version: ${zavorthVersion}`);
  }

  const reuseToken = deps.reuseToken || '';
  const lock = await readLockfile(ssh, ownershipId);

  if (isLockfileSkew(lock)) {
    const lpath = lockfilePath(ownershipId);
    log(
      `lockfile schema/ownership skew (${lock.reason}) at ${lpath} — failing closed: skipping reap, leaving remote state untouched`,
    );

    throw new RemoteLifecycleError(
      'remote-lockfile-skew',
      `The remote ownership record ${lpath} does not match this Zavorth Desktop build (${lock.reason}). ` +
        'It was probably written by a different or modified desktop build sharing this remote, or the file is corrupt. ' +
        'Refusing to reap or overwrite it — that could kill a live SSH backend owned by another build. ' +
        'If nothing else uses this remote, delete that file on the remote host and reconnect.',
    );
  }

  if (lock) {
    const pidAlive = await remotePidAlive(ssh, lock.pid);

    const owned =
      pidAlive &&
      (await pidIsOurDashboard(ssh, lock.pid, lock.spawnNonce, lock.zavorthPath, lock.zavorthHome, ownershipId, lock.profile));

    const reusable =
      pidAlive &&
      owned &&
      lock.port > 0 &&
      lock.profile === profile &&
      Boolean(reuseToken) &&
      lock.tokenFingerprint === fingerprintToken(reuseToken) &&
      lock.zavorthPath === zavorthPath &&
      lock.zavorthHome === zavorthHome;

    if (reusable) {
      const creationTime = lock.creationTime || (await remoteProcessCreationTime(ssh, lock.pid));

      if (creationTime && !lock.creationTime) {
        await writeLockfile(ssh, ownershipId, { ...lock, creationTime });
        lock.creationTime = creationTime;
      }

      assertBootstrapNotSuperseded(signal);
      await assertRemoteInstallUpdateClear(ssh, zavorthHome);
      const localPort = await openForward(deps, lock.port);

      try {
        const baseUrl = `http://127.0.0.1:${localPort}`;
        let reuseClassification: 'authenticated-ok' | 'authenticated-stale';

        try {
          reuseClassification = classifySshReuseProof(await probeReuseProof(baseUrl, reuseToken, lock.spawnNonce), lock.spawnNonce);
        } catch (cause) {
          const message = cause instanceof Error ? cause.message : String(cause ?? '');

          if (/^(401|403|404):/.test(message)) {
            reuseClassification = 'authenticated-stale';
          } else {
            throw new RemoteLifecycleError('transient-transport-error', 'Could not verify the existing SSH backend.', {
              cause,
            });
          }
        }

        if (reuseClassification === 'authenticated-stale') {
          assertBootstrapNotSuperseded(signal);
          await cancelForwardSafe(deps, localPort, lock.port);
          await assertRemoteInstallUpdateClear(ssh, zavorthHome);
          await cleanupStale(ssh, ownershipId, lock);
        } else {
          const token = await adoptOwnedServedToken(adoptServedToken, baseUrl, reuseToken, ssh, lock.pid, 'reused remote dashboard');

          assertBootstrapNotSuperseded(signal);
          log(`reusing remote dashboard pid=${lock.pid} port=${lock.port}`);

          return {
            baseUrl,
            token,
            tokenFingerprint: fingerprintToken(token),
            remotePort: lock.port,
            localPort,
            pid: lock.pid,
            reused: true,
            platform,
            zavorthPath,
            zavorthVersion,
            ownershipId,
            spawnNonce: lock.spawnNonce,
            logPath: lock.logPath,
            zavorthHome,
            startedAt: lock.startedAt,
            creationTime: lock.creationTime || '',
          };
        }
      } catch (error) {
        await cancelForwardSafe(deps, localPort, lock.port);
        throw error;
      }
    } else {
      assertBootstrapNotSuperseded(signal);
      await assertRemoteInstallUpdateClear(ssh, zavorthHome);
      await cleanupStale(ssh, ownershipId, lock, pidAlive);
    }
  }

  assertBootstrapNotSuperseded(signal);
  await assertRemoteInstallUpdateClear(ssh, zavorthHome);
  const spawnToken = mintToken();

  const spawned = await spawnRemoteDashboard(ssh, {
    zavorthPath,
    profile,
    token: spawnToken,
    ownershipId,
    zavorthHome,
    guestOnboarding,
    assertInstallClear: () => assertRemoteInstallUpdateClear(ssh, zavorthHome),
  });

  if ('existing' in spawned) {
    if (!reuseToken) {
      throw new RemoteLifecycleError(
        'remote-ownership-contended',
        'Another SSH connection owns this remote dashboard; a session token is required to reuse it.',
      );
    }

    await waitForRemoteSpawnCompletion(ssh, ownershipId, readyTimeoutMs);
    return connect({ ...deps, reuseToken });
  }

  const { pid, spawnNonce, logPath, tokenFilePath } = spawned;
  log(`spawned remote dashboard pid=${pid}`);
  const creationTime = await remoteProcessCreationTime(ssh, pid);

  const ownedSpawn: RemoteLockRecord = {
    ownershipId,
    spawnNonce,
    pid,
    port: 0,
    profile,
    zavorthPath,
    zavorthHome,
    logPath,
    tokenFingerprint: fingerprintToken(spawnToken),
    protocolVersion: PROTOCOL_VERSION,
    startedAt: new Date().toISOString(),
    ...(creationTime ? { creationTime } : {}),
  };

  let localPort = 0;
  let remotePort = 0;

  try {
    await writeLockfile(ssh, ownershipId, ownedSpawn);
    remotePort = await scrapeReadyPort(ssh, logPath, {
      timeoutMs: readyTimeoutMs,
      isAlive: () => remotePidAlive(ssh, pid),
      signal,
    });
    assertBootstrapNotSuperseded(signal);
    log(`remote dashboard bound port ${remotePort}`);

    localPort = await openForward(deps, remotePort);
    assertBootstrapNotSuperseded(signal);
    const baseUrl = `http://127.0.0.1:${localPort}`;
    await waitForZavorth(baseUrl, spawnToken);
    assertBootstrapNotSuperseded(signal);

    const token = await adoptOwnedServedToken(adoptServedToken, baseUrl, spawnToken, ssh, pid, 'remote dashboard');

    assertBootstrapNotSuperseded(signal);
    const tokenFingerprint = fingerprintToken(token);
    await writeLockfile(ssh, ownershipId, { ...ownedSpawn, port: remotePort, tokenFingerprint });
    assertBootstrapNotSuperseded(signal);

    return {
      baseUrl,
      token,
      tokenFingerprint,
      remotePort,
      localPort,
      pid,
      reused: false,
      platform,
      zavorthPath,
      zavorthVersion,
      ownershipId,
      spawnNonce,
      logPath,
      zavorthHome,
      startedAt: ownedSpawn.startedAt,
      creationTime: ownedSpawn.creationTime || '',
    };
  } catch (error) {
    if (localPort && remotePort) {
      await cancelForwardSafe(deps, localPort, remotePort);
    }

    try {
      await ssh.exec(`rm -f ${expandRemotePath(tokenFilePath)}`);
    } catch {
      void 0;
    }

    const pidAlive = await remotePidAlive(ssh, pid).catch(() => true);

    try {
      await cleanupStale(ssh, ownershipId, ownedSpawn, pidAlive);
    } catch (cleanupError) {
      if (error instanceof RemoteLifecycleError) {
        error.cleanupCause = cleanupError;
      }
    }

    throw error;
  }
}
