import { describe, it, expect, beforeEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { ZavorthUnifiedDoctorService } from '../../../../src/domain/governance/application/ZavorthUnifiedDoctorService.js';
import { VoiceConsentFileStorage } from '../../../../src/domain/channels/infrastructure/adapters/voice/VoiceConsentFileStorage.js';

describe('ZavorthUnifiedDoctorService', () => {
  let doctor: ZavorthUnifiedDoctorService;

  beforeEach(() => {
    doctor = new ZavorthUnifiedDoctorService();
  });

  it('runs unified audit across all 5 categories', async () => {
    const report = await doctor.runAudit();

    expect(report).toBeDefined();
    expect(report.categories).toHaveLength(5);

    const categoryNames = report.categories.map((c) => c.category);
    expect(categoryNames).toContain('models');
    expect(categoryNames).toContain('voice');
    expect(categoryNames).toContain('plugins');
    expect(categoryNames).toContain('channels');
    expect(categoryNames).toContain('security');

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

  it('persists the voice consent it repairs', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-doctor-'));
    try {
      const scopedDoctor = new ZavorthUnifiedDoctorService({ projectRoot: root });

      await scopedDoctor.runAudit({ fix: true });

      const stored = new VoiceConsentFileStorage(
        path.join(root, 'data', 'runtime', 'voice', 'consent.json'),
      );
      expect(stored.load('cli-operator', 'voice-capture-local')?.status).toBe('accepted');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
