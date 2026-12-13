// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createBackendPoolManager,
  stopManagedPoolProcess,
  waitForManagedPoolProcessExit,
  type ManagedPoolProcess,
} from '../electron/bridge/BackendPoolManager.js';
import { ProfileBackendManager } from '../electron/bridge/gateway/ProfileBackendManager.js';
import type { DesktopGatewayProfile } from '../electron/bridge/gateway/DesktopProfileRegistry.js';
import type { RemoteDashboardConnection } from '../electron/bridge/gateway/RemoteLifecycle.js';
import type { SshConnection } from '../electron/bridge/gateway/SshConnection.js';

const disposables: Array<() => Promise<void>> = [];

afterEach(async () => {
  for (const dispose of disposables.splice(0)) {
    await dispose();
  }
});

const sshProfile: DesktopGatewayProfile = {
  id: 'box',
  label: 'Box',
  url: 'ws://127.0.0.1:18789/',
  kind: 'ssh',
  token: 'reuse-token',
  ssh: { host: 'box.example.com', user: 'alice', port: 2222, identityFile: '/home/a/.ssh/id' },
};

function descriptor(overrides: Partial<RemoteDashboardConnection> = {}): RemoteDashboardConnection {
  return {
    baseUrl: 'http://127.0.0.1:19000',
    token: 'served-token',
    tokenFingerprint: 'f'.repeat(32),
    remotePort: 9119,
    localPort: 19000,
    pid: 4242,
    reused: false,
    platform: { os: 'Linux', arch: 'x86_64' },
    zavorthPath: '/home/u/.local/bin/zavorth',
    zavorthVersion: 'Zavorth Agent v9.9.9',
    ownershipId: 'a'.repeat(32),
    spawnNonce: 'b'.repeat(16),
    logPath: '/home/u/.zavorth/desktop-ssh/x/abc.log',
    zavorthHome: '/home/u/.zavorth',
    startedAt: '2026-01-01T00:00:00.000Z',
    creationTime: 'linux:123',
    ...overrides,
  };
}

function fakeConnection() {
  return {
    open: vi.fn(async () => undefined),
    exec: vi.fn(async (command: string) => {
      if (command.includes('backend.lock.json') && command.includes('cat ')) return '';
      if (command.includes('kill -0')) return 'ALIVE';
      return '';
    }),
    forward: vi.fn(async () => undefined),
    cancelForward: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
  };
}

function makeManager(overrides: {
  connection: ReturnType<typeof fakeConnection>;
  connectRemote?: (deps: never) => Promise<RemoteDashboardConnection>;
}) {
  const pool = createBackendPoolManager<ManagedPoolProcess>({
    initialLimits: { maxBackends: 4, idleMs: 60_000 },
    stopChild: stopManagedPoolProcess,
    waitForExit: waitForManagedPoolProcessExit,
  });
  const keepalive = {
    start: vi.fn(),
    stop: vi.fn(),
    stopAll: vi.fn(),
    isArmed: vi.fn(() => false),
    openUrl: vi.fn(() => null),
  };
  const manager = new ProfileBackendManager(pool, undefined, {
    createSshConnection: () => overrides.connection as unknown as SshConnection,
    connectRemote: (overrides.connectRemote ?? (async () => descriptor())) as never,
    keepaliveRegistry: keepalive as never,
  });
  disposables.push(async () => {
    await manager.dispose();
    await pool.dispose();
  });
  return { manager, pool, keepalive };
}

describe('ProfileBackendManager SSH wiring', () => {
  it('ensures an SSH backend through connection + lifecycle and registers the tunneled descriptor', async () => {
    const connection = fakeConnection();
    const connectRemote = vi.fn(async () => descriptor());
    const { manager, pool, keepalive } = makeManager({ connection, connectRemote: connectRemote as never });

    const result = await manager.ensureBackend(sshProfile);
    expect(result.ok).toBe(true);
    expect(result.mode).toBe('remote-descriptor');
    expect(result.url).toBe('ws://127.0.0.1:19000/');
    expect(connection.open).toHaveBeenCalledTimes(1);
    expect(connectRemote).toHaveBeenCalledTimes(1);
    expect(keepalive.start).toHaveBeenCalledWith('box', { baseUrl: 'http://127.0.0.1:19000', token: 'served-token' });

    const entry = pool.getEntry('conn:remote::box');
    expect(entry?.url).toBe('ws://127.0.0.1:19000/');
  });

  it('reuses the established SSH state on a second ensure without redialing', async () => {
    const connection = fakeConnection();
    const connectRemote = vi.fn(async () => descriptor());
    const { manager } = makeManager({ connection, connectRemote: connectRemote as never });

    await manager.ensureBackend(sshProfile);
    const again = await manager.ensureBackend(sshProfile);
    expect(again.ok).toBe(true);
    expect(connection.open).toHaveBeenCalledTimes(1);
    expect(connectRemote).toHaveBeenCalledTimes(1);
  });

  it('stopProfile runs the disconnect-then-close SSH teardown', async () => {
    const connection = fakeConnection();
    const { manager } = makeManager({ connection });
    await manager.ensureBackend(sshProfile);

    await manager.stopProfile('box');
    // disconnect reads the lockfile through the still-open connection first.
    expect(connection.exec).toHaveBeenCalledWith(expect.stringContaining('backend.lock.json'));
    expect(connection.close).toHaveBeenCalled();
  });

  it('refuses a managed update without an established SSH backend', async () => {
    const connection = fakeConnection();
    const { manager } = makeManager({ connection });
    const correlation = '123e4567-e89b-42d3-a456-426614174000';
    const refused = await manager.updateSshProfile(sshProfile, correlation);
    expect(refused.ok).toBe(false);
  });
});
