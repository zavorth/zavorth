import fs from 'node:fs';
import path from 'node:path';
import { ZavorthResidentDaemon } from '../../../../src/domain/execution/resident/ZavorthResidentDaemon.js';
import { ResidentDeploymentService } from '../../../../src/domain/execution/resident/ResidentDeploymentService.js';

describe('24/7 Sovereign Resident Daemon Process (F16.4)', () => {
  const testStateDir = path.resolve('data/test-runtime-daemon');

  beforeAll(() => {
    fs.mkdirSync(testStateDir, { recursive: true });
  });

  afterAll(() => {
    try {
      fs.rmSync(testStateDir, { recursive: true, force: true });
    } catch {
      // Cleanup best effort
    }
  });

  it('initializes, pulses heartbeat, and manages lifecycle cleanly', async () => {
    const daemon = new ZavorthResidentDaemon({
      stateDir: testStateDir,
      heartbeatIntervalSeconds: 1,
      enableSentinel: false, // In unit tests, avoid binding named pipes
      port: 3888,
      publicWebhookUrl: 'https://tunnel.zavorth.internal',
    });

    const initialSnapshot = daemon.getSnapshot();
    expect(initialSnapshot.running).toBe(false);
    expect(initialSnapshot.pid).toBeNull();

    // 1. Start daemon
    await daemon.start();

    const runningSnapshot = daemon.getSnapshot();
    expect(runningSnapshot.running).toBe(true);
    expect(runningSnapshot.pid).toBe(process.pid);
    expect(runningSnapshot.startedAt).toBeDefined();
    expect(runningSnapshot.publicWebhookUrl).toBe('https://tunnel.zavorth.internal');
    expect(runningSnapshot.subsystems.gateway).toBe('running');
    expect(runningSnapshot.subsystems.watcher).toBe('running');
    expect(runningSnapshot.subsystems.scheduler).toBe('running');

    // 2. Verify physical state files created on disk
    const heartbeatFile = path.join(testStateDir, 'resident.heartbeat');
    const daemonFile = path.join(testStateDir, 'daemon.json');

    expect(fs.existsSync(heartbeatFile)).toBe(true);
    expect(fs.existsSync(daemonFile)).toBe(true);

    const daemonJson = JSON.parse(fs.readFileSync(daemonFile, 'utf8'));
    expect(daemonJson.status).toBe('running');
    expect(daemonJson.pid).toBe(process.pid);
    expect(daemonJson.publicWebhookUrl).toBe('https://tunnel.zavorth.internal');
    expect(daemonJson.command).toContain('bin/zavorth-daemon.js');

    // 3. Verify ResidentDeploymentService detects active daemon
    const deploymentService = new ResidentDeploymentService({
      stateDir: testStateDir,
    });
    const status = deploymentService.getResidentStatus();
    expect(status.alive).toBe(true);
    expect(status.pid).toBe(process.pid);
    expect(status.verifiedHeartbeat).toBe(true);

    // 4. Stop daemon cleanly
    await daemon.stop();

    const stoppedSnapshot = daemon.getSnapshot();
    expect(stoppedSnapshot.running).toBe(false);
    expect(stoppedSnapshot.pid).toBeNull();

    const stoppedDaemonJson = JSON.parse(fs.readFileSync(daemonFile, 'utf8'));
    expect(stoppedDaemonJson.status).toBe('stopped');
    expect(stoppedDaemonJson.pid).toBeNull();
  });
});
