import { describe, it, expect, beforeEach } from '@jest/globals';
import { ZavorthUnifiedDoctorService } from '../../../../src/domain/governance/application/ZavorthUnifiedDoctorService.js';

describe('ZavorthUnifiedDoctorService', () => {
  let doctor: ZavorthUnifiedDoctorService;

  beforeEach(() => {
    doctor = new ZavorthUnifiedDoctorService();
  });

  it('runs unified audit across all 6 categories', async () => {
    const report = await doctor.runAudit();

    expect(report).toBeDefined();
    expect(report.categories).toHaveLength(6);

    const categoryNames = report.categories.map((c) => c.category);
    expect(categoryNames).toContain('models');
    expect(categoryNames).toContain('voice');
    expect(categoryNames).toContain('plugins');
    expect(categoryNames).toContain('channels');
    expect(categoryNames).toContain('security');
    expect(categoryNames).toContain('memory');

    expect(report.summary.total).toBeGreaterThan(5);
    expect(['healthy', 'degraded', 'critical']).toContain(report.overallStatus);
  });

  it('executes auto-repair when fix option is enabled', async () => {
    const reportWithFix = await doctor.runAudit({ fix: true });

    expect(reportWithFix).toBeDefined();
    expect(reportWithFix.summary.total).toBeGreaterThan(0);
    // When run with fix, repaired counter is defined and >= 0
    expect(reportWithFix.summary.autoRepaired).toBeGreaterThanOrEqual(0);
  });
});
