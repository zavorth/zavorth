// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  buildSpawnCommand,
  classifySshReuseProof,
  connect,
  fingerprintToken,
  lockfilePath,
  scrapeReadyPort,
  spawnLogPath,
  validateOwnershipId,
  type RemoteLifecycleDeps,
} from '../electron/bridge/gateway/RemoteLifecycle.js';

const OWNERSHIP_ID = 'a'.repeat(32);
const SPAWN_NONCE = 'b'.repeat(16);
const ZAVORTH_PATH = '/home/u/.local/bin/zavorth';
const ZAVORTH_HOME = '/home/u/.zavorth';

function fakeExec(options: { lockfile?: string; spawnPidLine?: string } = {}): RemoteLifecycleDeps['ssh']['exec'] {
  return vi.fn(async (command: string) => {
    if (command.includes('serve --help')) return 'help ssh-session-token-file ssh-owner-nonce YES';
    if (command.includes('/proc/{pid}/cmdline')) return 'OWNED';
    if (command.includes('--isolated')) return options.spawnPidLine ?? '4243\n';
    if (command.includes('.zavorth-update-in-progress') && command.includes('python3 -c')) return 'CLEAR';
    if (command.includes('uname -s')) return 'Linux\nx86_64';
    if (command.includes('ZAVORTH_HOME:-')) return `${ZAVORTH_HOME}\n`;
    if (command.includes('command -v zavorth')) return `${ZAVORTH_PATH}\n`;
    if (command.includes('[ -x ')) return 'OK';
    if (command.includes('--version')) return 'Zavorth Agent v9.9.9-test\n';
    if (command.includes('/proc/{pid}/cmdline')) return 'OWNED';
    if (command.includes('lstart')) return '';
    if (command.includes('kill -0') && command.includes('ALIVE')) return 'ALIVE';
    if (command.includes('backend.lock.json') && command.includes('cat ')) return options.lockfile ?? '';
    if (command.includes('cat ') && command.includes('.log')) return 'ZAVORTH_DASHBOARD_READY port=9119\n';
    return '';
  });
}

function baseDeps(overrides: Partial<RemoteLifecycleDeps> = {}): RemoteLifecycleDeps {
  return {
    ssh: { exec: fakeExec() },
    ownershipId: OWNERSHIP_ID,
    forward: vi.fn(async () => undefined),
    pickLocalPort: vi.fn(async () => 19000),
    waitForZavorth: vi.fn(async () => undefined),
    probeReuseProof: vi.fn(async () => ({
      ok: true,
      sshOwnerNonce: SPAWN_NONCE,
      protocolVersion: 1,
      runtimeIntact: true,
    })),
    adoptServedToken: vi.fn(async (_baseUrl: string, expected: string) => expected),
    rememberLog: vi.fn(),
    ...overrides,
  };
}

describe('pure helpers', () => {
  it('validates ownership ids and builds lockfile paths', () => {
    expect(validateOwnershipId(OWNERSHIP_ID)).toBe(OWNERSHIP_ID);
    expect(() => validateOwnershipId('short')).toThrow('ownership ID');
    expect(lockfilePath(OWNERSHIP_ID)).toBe(`~/.zavorth/desktop-ssh/${OWNERSHIP_ID}/backend.lock.json`);
    expect(spawnLogPath(OWNERSHIP_ID, SPAWN_NONCE)).toContain(`${SPAWN_NONCE}.log`);
  });

  it('classifies reuse proofs and fingerprints tokens without storing secrets', () => {
    expect(
      classifySshReuseProof({ ok: true, sshOwnerNonce: SPAWN_NONCE, protocolVersion: 1, runtimeIntact: true }, SPAWN_NONCE),
    ).toBe('authenticated-ok');
    expect(
      classifySshReuseProof({ ok: true, sshOwnerNonce: 'other', protocolVersion: 1, runtimeIntact: true }, SPAWN_NONCE),
    ).toBe('authenticated-stale');
    const fingerprint = fingerprintToken('secret-token-value');
    expect(fingerprint).toHaveLength(32);
    expect(fingerprint).not.toContain('secret');
  });

  it('builds a detached isolated serve command carrying nonce and token file', () => {
    const command = buildSpawnCommand(ZAVORTH_PATH, 'work', {
      spawnNonce: SPAWN_NONCE,
      tokenFilePath: spawnLogPath(OWNERSHIP_ID, SPAWN_NONCE).replace('.log', '.token'),
      logPath: spawnLogPath(OWNERSHIP_ID, SPAWN_NONCE),
      zavorthHome: ZAVORTH_HOME,
      ownershipId: OWNERSHIP_ID,
      reservationNonce: SPAWN_NONCE,
      lockMetadata: {
        ownershipId: OWNERSHIP_ID,
        spawnNonce: SPAWN_NONCE,
        port: 0,
        profile: 'work',
        zavorthPath: ZAVORTH_PATH,
        zavorthHome: ZAVORTH_HOME,
        logPath: spawnLogPath(OWNERSHIP_ID, SPAWN_NONCE),
        tokenFingerprint: fingerprintToken('tok'),
        protocolVersion: 1,
        startedAt: '2026-01-01T00:00:00.000Z',
      },
    });
    expect(command).toContain('serve --isolated --host 127.0.0.1 --port 0');
    expect(command).toContain(`--ssh-owner-nonce ${SPAWN_NONCE}`);
    expect(command).toContain('--ssh-session-token-file');
    expect(command).toContain('setsid');
  });

  it('scrapeReadyPort parses the announced port from the spawn log', async () => {
    const ssh = { exec: fakeExec() };
    await expect(scrapeReadyPort(ssh, spawnLogPath(OWNERSHIP_ID, SPAWN_NONCE), { timeoutMs: 2000 })).resolves.toBe(9119);
  });
});

describe('connect reuse path', () => {
  it('reuses a proven owned dashboard through a fresh forward', async () => {
    const reuseToken = 'reuse-token-123';
    const lockfile = JSON.stringify({
      schemaVersion: 2,
      pid: 4242,
      port: 9119,
      ownershipId: OWNERSHIP_ID,
      spawnNonce: SPAWN_NONCE,
      tokenFingerprint: fingerprintToken(reuseToken),
      protocolVersion: 1,
      profile: '',
      zavorthPath: ZAVORTH_PATH,
      zavorthHome: ZAVORTH_HOME,
      logPath: spawnLogPath(OWNERSHIP_ID, SPAWN_NONCE),
      startedAt: '2026-01-01T00:00:00.000Z',
    });
    const deps = baseDeps({
      ssh: { exec: fakeExec({ lockfile }) },
      reuseToken,
    });
    const result = await connect(deps);
    expect(result.reused).toBe(true);
    expect(result.baseUrl).toBe('http://127.0.0.1:19000');
    expect(result.remotePort).toBe(9119);
    expect(result.pid).toBe(4242);
    expect(deps.forward).toHaveBeenCalledWith(19000, 9119);
  });
});

describe('connect spawn path', () => {
  it('spawns a fresh isolated dashboard, scrapes its port, adopts the served token', async () => {
    const deps = baseDeps();
    const result = await connect(deps);
    expect(result.reused).toBe(false);
    expect(result.remotePort).toBe(9119);
    expect(result.localPort).toBe(19000);
    expect(result.pid).toBe(4243);
    expect(result.token.length).toBeGreaterThan(0);
    expect(deps.waitForZavorth).toHaveBeenCalledWith('http://127.0.0.1:19000', expect.any(String));
  });
});
