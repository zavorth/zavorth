/**
 * ssh-connection.ts
 *
 * Pure, electron-free OpenSSH ControlMaster connection manager for Desktop SSH
 * remote mode. Uses the system `ssh` client (not a JS SSH library) so it
 * inherits ~/.ssh/config, the agent, jump hosts (ProxyJump), and hardware keys
 * for free — the same rationale as tools/environments/ssh.py.
 *
 * No `import 'electron'` so it is unit-testable without Electron. main.ts
 * wires it into the electron-coupled lifecycle.
 *
 * Conventions mirrored from tools/environments/ssh.py:
 *   - ControlMaster=auto + ControlPersist so one TCP/auth handshake is reused
 *     across exec/forward operations.
 *   - Hashed control-socket filename under a short tmpdir to stay under the
 *     104-byte sun_path limit macOS enforces on Unix domain sockets.
 *   - BatchMode=yes for every programmatic invocation — a spawned ssh must
 *     never hang on an interactive prompt (passphrase / 2FA). If auth needs
 *     interactivity we fail fast and tell the user to load the key into their
 *     agent.
 *
 * Host-key policy: StrictHostKeyChecking=accept-new (trust-on-first-use, log
 * the fingerprint), never `no`. A host-key *change* fails closed with the
 * verbatim OpenSSH error surfaced to the UI.
 *
 * Every operation is raced against a hard timeout. A half-open TCP connection
 * after laptop sleep can leave ssh hanging indefinitely rather than erroring;
 * timeout is treated as connection-dead so the caller does a full reconnect
 * rather than retrying in place.
 */
declare const DEFAULT_CONNECT_TIMEOUT_MS = 15000;
declare const DEFAULT_EXEC_TIMEOUT_MS = 20000;
declare const DEFAULT_FORWARD_TIMEOUT_MS = 15000;
declare const CONTROL_PERSIST_SECONDS = 300;
declare function validateSshTarget(host: any, user: any, port: any): void;
declare function validateKeyPath(keyPath: any): void;
declare function redactSecrets(text: any): string;
declare function controlSocketPath(user: any, host: any, port: any, baseDir?: any, identity?: any): string;
declare function baseSshOptions(controlPath: any, connectTimeoutMs?: any): string[];
declare function hostArgs({ port, keyPath }?: {
    port?: number | string;
    keyPath?: string;
}): string[];
declare function target(user: any, host: any): any;
declare function buildExecArgs(conn: any, remoteCommand: any, connectTimeoutMs?: any): any[];
declare function buildControlArgs(conn: any, op: any, extra?: string[], connectTimeoutMs?: any): any[];
declare function buildMasterArgs(conn: any, connectTimeoutMs?: any): any[];
declare function buildInteractiveSshArgs(conn: any, remoteCwd: any, connectTimeoutMs?: any, remoteCommand?: any): any[];
declare function forwardSpec(localPort: any, remotePort: any, remoteHost?: string): string;
declare const SSH_ERROR: {
    UNREACHABLE: string;
    AUTH_FAILED: string;
    HOST_KEY_CHANGED: string;
    TIMEOUT: string;
    UNKNOWN: string;
};
declare function classifySshError(stderr: any): string;
declare function sshErrorMessage(kind: any, conn: any, stderr?: any): string;
declare function runSsh(args: any, { timeoutMs, spawnFn, stdin, stdinData, signal }?: any): Promise<unknown>;
declare function stopTunnelChild(child: any, timeoutMs?: number): Promise<void>;
declare class SshConnection {
    host: string;
    user: string;
    port: number;
    keyPath: string;
    controlPath: string;
    _spawnFn: any;
    _log: (msg: string) => void;
    _connectTimeoutMs: number;
    _execTimeoutMs: number;
    _forwardTimeoutMs: number;
    _tunnelRestartLimit: number;
    _tunnelRestartDelayMs: number;
    _opened: boolean;
    _mux: boolean;
    _tunnels: Map<string, any>;
    constructor(cfg: any, opts?: any);
    _logLine(msg: any): void;
    _fail(stderrOrErr: any, fallbackKind?: string): any;
    open({ signal }?: any): Promise<void>;
    isAlive({ signal }?: any): Promise<boolean>;
    _verifyMuxChannel({ signal }?: any): Promise<boolean>;
    _evictStaleMaster(): Promise<void>;
    exec(remoteCommand: any, { timeoutMs, stdinData }?: any): Promise<any>;
    _startNoMuxTunnelChild(tunnel: any, spec: string, args: string[], localPort: number | string): Promise<void>;
    _handleNoMuxTunnelFlap(tunnel: any, spec: string, args: string[], localPort: number | string, cause: string): void;
    forward(localPort: any, remotePort: any, remoteHost?: string): Promise<void>;
    cancelForward(localPort: any, remotePort: any, remoteHost?: string): Promise<void>;
    close(): Promise<void>;
}
declare function pickLocalPort(): Promise<unknown>;
declare function createSshProbeConnection(config: any, options?: any): SshConnection;
declare function assertBootstrapNotSuperseded(signal: any): void;
export { assertBootstrapNotSuperseded, baseSshOptions, buildControlArgs, buildExecArgs, buildInteractiveSshArgs, buildMasterArgs, classifySshError, CONTROL_PERSIST_SECONDS, controlSocketPath, createSshProbeConnection, DEFAULT_CONNECT_TIMEOUT_MS, DEFAULT_EXEC_TIMEOUT_MS, DEFAULT_FORWARD_TIMEOUT_MS, forwardSpec, hostArgs, pickLocalPort, redactSecrets, runSsh, SSH_ERROR, SshConnection, sshErrorMessage, stopTunnelChild, target, validateKeyPath, validateSshTarget };
