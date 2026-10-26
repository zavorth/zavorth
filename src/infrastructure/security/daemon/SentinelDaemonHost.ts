import {
  ZavorthSentinelDaemon,
  getDefaultSentinelSocketPath,
} from '../../../domain/domain/security/sentinel/ZavorthSentinelDaemon.js';

/**
 * Standalone Sentinel daemon host (F13.1 out-of-process entrypoint).
 *
 * Runs the sentinel supervisor as its own operating-system process. The
 * handshake line — socket path, per-instance authentication token and the
 * daemon PID — is written exactly once to stdout; credentials never touch
 * argv, which would be visible to any process listing tool.
 *
 * Lifecycle contract with the launcher:
 * - stdout line 1: the JSON handshake, then stdout stays silent.
 * - stdin close (parent gone) or SIGTERM/SIGINT stops the daemon and exits.
 */

const daemon = new ZavorthSentinelDaemon({
  // Unique pipe per spawn so parallel supervisors (jest workers, multiple
  // surfaces) never collide on the default socket name.
  socketPath: getDefaultSentinelSocketPath(`host-${process.pid}-${Date.now().toString(36)}`),
});

const shutdown = (signal: string): void => {
  void daemon
    .stop()
    .catch(() => undefined)
    .finally(() => process.exit(signal === 'SIGTERM' ? 0 : 0));
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Parent-death detection: when the launcher dies, the stdin pipe closes and
// the daemon must never survive as an orphan holding a socket.
process.stdin.resume();
process.stdin.on('end', () => shutdown('stdin-end'));
process.stdin.on('error', () => shutdown('stdin-error'));

const main = async (): Promise<void> => {
  await daemon.start();
  const handshake = {
    sentinelHandshake: true,
    socketPath: daemon.getSocketPath(),
    authToken: daemon.getAuthToken(),
    pid: process.pid,
  };
  process.stdout.write(`${JSON.stringify(handshake)}\n`);
};

void main().catch((err: unknown) => {
  process.stderr.write(`sentinel host fatal: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
