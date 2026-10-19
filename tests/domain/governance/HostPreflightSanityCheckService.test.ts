import { HostPreflightSanityCheckService } from '../../../src/domain/governance/infrastructure/health/HostPreflightSanityCheckService.js';
import { OperationalReadinessToolingService } from '../../../src/domain/governance/infrastructure/health/OperationalReadinessToolingService.js';

describe('HostPreflightSanityCheckService', () => {
  const now = () => new Date('2026-06-01T12:00:00.000Z');

  it('inspects host disk, ports, docker and runtime synchronously and asynchronously', async () => {
    const service = new HostPreflightSanityCheckService({
      now,
      targetPath: process.cwd(),
      probedPorts: [39991, 39992],
    });

    const syncSnapshot = service.checkSanitySync();
    expect(syncSnapshot).toBeDefined();
    expect(syncSnapshot.disk.totalBytes).toBeGreaterThan(0);
    expect(syncSnapshot.disk.availableBytes).toBeGreaterThan(0);
    expect(syncSnapshot.disk.percentFree).toBeGreaterThanOrEqual(0);
    expect(['healthy', 'degraded', 'critical']).toContain(syncSnapshot.disk.status);

    expect(syncSnapshot.runtime.engine).toBe('node');
    expect(syncSnapshot.runtime.nodeVersion).toBeDefined();
    expect(syncSnapshot.runtime.platform).toBe(process.platform);
    expect(syncSnapshot.runtime.heapUsedMb).toBeGreaterThan(0);

    expect(syncSnapshot.ports).toHaveLength(2);
    expect(syncSnapshot.ports[0].port).toBe(39991);
    expect(syncSnapshot.ports[1].port).toBe(39992);

    expect(['active', 'inactive', 'not-installed']).toContain(syncSnapshot.docker.status);

    expect(syncSnapshot.checks.length).toBeGreaterThanOrEqual(3);
    expect(['healthy', 'degraded', 'critical']).toContain(syncSnapshot.status);

    const asyncSnapshot = await service.checkSanity();
    expect(asyncSnapshot.checkedAt).toBe('2026-06-01T12:00:00.000Z');
    expect(asyncSnapshot.status).toBe(syncSnapshot.status);
  });

  it('integrates seamlessly with OperationalReadinessToolingService and formats doctor text', () => {
    const readinessService = new OperationalReadinessToolingService({
      now,
    });

    const hostSnapshot = readinessService.checkHostPreflight();
    expect(hostSnapshot.disk.availableBytes).toBeGreaterThan(0);

    const doctorText = readinessService.formatDoctorText();
    expect(doctorText).toContain('Zavorth Operational Consistency Doctor');
    expect(doctorText).toContain('Host Preflight Sanity Check:');
    expect(doctorText).toContain('Storage:');
    expect(doctorText).toContain('Runtime:');
    expect(doctorText).toContain('Ports:');
  });
});
